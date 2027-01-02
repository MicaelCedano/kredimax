// «Fecha en que pagó» (0134): mora, puntualidad, promesas, caja, permisos, límites, reverso y auditoría. Todo se revierte al final.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import sharp from 'sharp';
const line = process.env.DATABASE_URL ? `DATABASE_URL=${process.env.DATABASE_URL}` : readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/).find(x => x.startsWith('DATABASE_URL='));
const url = new URL(line.slice(13).trim().replace(/^['"]|['"]$/g, ''));
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw Error('Local database required');
const sql = postgres(url.toString(), { max: 1, prepare: false });
const tenant = randomUUID(), branch = randomUUID(), admin = randomUUID(), cashier = randomUUID();
const image = await sharp({ create: { width: 30, height: 40, channels: 3, background: 'white' } }).webp().toBuffer();
const rollback = Error('ROLLBACK_PAID_ON');
let imei = 990833000000000, contracts = 0;
try { try { await sql.begin(async tx => {
  const [{ today }] = await tx`SELECT (now() AT TIME ZONE 'America/Santo_Domingo')::date::text AS today`;
  const day = offset => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
  for (const id of [admin, cashier]) await tx`INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data) VALUES(${id},'authenticated','authenticated',${id + '@example.test'},'',now(),now(),now(),'{}','{}')`;
  await tx`INSERT INTO public.tenants(id,name) VALUES(${tenant},'Disposable paid-on test')`;
  await tx`INSERT INTO public.branches(id,tenant_id,name,code) VALUES(${branch},${tenant},'Home','P-HOME')`;
  await tx`INSERT INTO public.tenant_memberships(tenant_id,user_id,role,branch_id) VALUES(${tenant},${admin},'tenant_admin',${branch}),(${tenant},${cashier},'cashier',${branch})`;
  // 0.25% de 56,000 = 140 por día, con 3 días de gracia.
  await tx`INSERT INTO public.financing_settings(tenant_id) VALUES(${tenant}) ON CONFLICT DO NOTHING`;
  await tx`UPDATE public.financing_settings SET late_fee_enabled=true,late_fee_percent=0.25,late_fee_grace_days=3,late_fee_model='daily_per_financed' WHERE tenant_id=${tenant}`;
  await tx`UPDATE public.financing_settings SET late_fee_enabled_from=${day(-60)} WHERE tenant_id=${tenant}`;
  const asOwner = () => tx.unsafe('RESET ROLE');
  const asUser = async id => { await tx.unsafe('SET LOCAL ROLE authenticated'); await tx`SELECT set_config('request.jwt.claim.sub',${id},true),set_config('request.jwt.claims',${JSON.stringify({ sub: id, aal: 'aal1' })},true)`; };
  const reject = async (fn, pattern) => { let rejected = false; try { await tx.savepoint(fn); } catch (e) { assert.match(e.message, pattern); rejected = true; } assert.equal(rejected, true, `expected ${pattern}`); };
  /** Préstamo activo de 56,000 entregado hace 40 días; dues = días desde hoy en que vence cada cuota de 6,450. */
  const makeLoan = async (dues, delivered = -40) => {
    await asOwner();
    const customer = randomUUID(), device = randomUUID(), contract = randomUUID(), loan = randomUUID();
    await tx`INSERT INTO public.customers(id,tenant_id,branch_id,full_name) VALUES(${customer},${tenant},${branch},'Cliente de prueba')`;
    await tx`INSERT INTO public.devices(id,tenant_id,branch_id,imei,brand,model) VALUES(${device},${tenant},${branch},${String(++imei)},'Test','PaidOn')`;
    await tx`INSERT INTO public.credit_contracts(id,tenant_id,branch_id,customer_id,contract_number,terms) VALUES(${contract},${tenant},${branch},${customer},${`P-${++contracts}`},'{}')`;
    await tx`INSERT INTO public.loans(id,tenant_id,branch_id,customer_id,contract_id,device_id,status,sale_price,down_payment,principal,interest_rate,installment_count,calculation_strategy,delivered_at) VALUES(${loan},${tenant},${branch},${customer},${contract},${device},'active',100000,44000,56000,72,12,'paid-on-fixture',${day(delivered)})`;
    for (const [index, due] of dues.entries()) await tx`INSERT INTO public.installments(tenant_id,loan_id,sequence,due_date,amount_due) VALUES(${tenant},${loan},${index + 1},${day(due)},6450)`;
    await asUser(admin);
    return { loan, customer };
  };
  const pay = async (loan, amount, paidOn = null, { key = randomUUID(), sp = tx } = {}) =>
    (await sp`SELECT public.record_loan_payment_with_evidence(p_loan_id=>${loan},p_amount=>${amount},p_idempotency_key=>${key},p_payment_method=>'cash',p_reference=>'PAID-ON',p_evidence_image=>${image},p_signed_receipt_attested=>true,p_paid_on=>${paidOn}::date) AS id`)[0].id;
  const refresh = () => tx`SELECT public.refresh_late_fees(${tenant})`;
  const fee = async loan => { const [row] = await tx`SELECT days_late,amount::text,amount_paid::text,waived_amount::text,status FROM public.late_fees WHERE loan_id=${loan}`; return row ? { ...row } : null; };
  const metrics = async customer => { await asOwner(); const [{ m }] = await tx`SELECT app_private.customer_level_metrics(${tenant},${customer}) AS m`; await asUser(admin); return m; };
  const paymentRow = async id => ({ ...(await tx`SELECT paid_on::text,(received_at AT TIME ZONE 'America/Santo_Domingo')::date::text AS received FROM public.payments WHERE id=${id}`)[0] });
  const audit = async id => (await tx`SELECT metadata FROM public.audit_logs WHERE entity_id=${id} AND action='payment.backdated'`)[0]?.metadata ?? null;
  const unpaid = async loan => (await tx`SELECT sequence,amount_paid::text AS paid,status::text FROM public.installments WHERE loan_id=${loan} ORDER BY sequence`).map(r => `${r.sequence}:${r.paid}:${r.status}`);

  // 1. El caso que lo motivó: vence ayer, paga ayer y se registra hoy.
  {
    const late = await makeLoan([-1, 30]); await pay(late.loan, 6450);
    assert.equal((await metrics(late.customer)).latePaidInstallments, 1); // sin la fecha queda como tarde, igual que antes
    const a = await makeLoan([-1, 30]); const id = await pay(a.loan, 6450, day(-1));
    assert.deepEqual(await paymentRow(id), { paid_on: day(-1), received: today });
    const m = await metrics(a.customer); assert.equal(m.onTimeInstallments, 1); assert.equal(m.latePaidInstallments, 0);
    const log = await audit(id); assert.equal(log.paidOn, day(-1)); assert.equal(log.recordedOn, today); assert.equal(Number(log.lateFeeRemoved), 0);
    // La caja lo recibe hoy.
    const report = async d => (await tx`SELECT public.cash_day_report(${tenant},${d}) AS r`)[0].r.filter(r => r.sellerId === admin).reduce((s, r) => s + Number(r.cash), 0);
    assert.equal(await report(today), 12900); assert.equal(await report(day(-1)), 0);
  }
  // 2. Mora ya generada (4 días) que no correspondía: se quita completa y queda en auditoría.
  {
    const a = await makeLoan([-7, 30]); await refresh();
    assert.deepEqual(await fee(a.loan), { days_late: 4, amount: '560.00', amount_paid: '0.00', waived_amount: '0.00', status: 'open' });
    await reject(sp => pay(a.loan, 12900.01, day(-5), { sp }), /PAYMENT_EXCEEDS_BALANCE/); // el saldo de ese día no incluye mora
    const id = await pay(a.loan, 6450, day(-5));
    assert.equal(await fee(a.loan), null); assert.deepEqual(await unpaid(a.loan), ['1:6450.00:paid', '2:0.00:pending']);
    assert.equal(Number((await audit(id)).lateFeeRemoved), 560);
    await refresh(); assert.equal(await fee(a.loan), null);
    // Al revertirlo, la mora vuelve completa.
    await tx`SELECT public.reverse_loan_payment(${id},'Prueba de reverso')`; await refresh();
    assert.equal((await fee(a.loan)).amount, '560.00');
  }
  // 3. Mora que sí correspondía hasta ese día: 2 de 4 días, y se cobra primero.
  {
    const a = await makeLoan([-7, 30]); await refresh(); const id = await pay(a.loan, 6730, day(-2));
    assert.deepEqual(await fee(a.loan), { days_late: 2, amount: '280.00', amount_paid: '280.00', waived_amount: '0.00', status: 'paid' });
    assert.deepEqual(await unpaid(a.loan), ['1:6450.00:paid', '2:0.00:pending']);
    await refresh(); assert.equal((await fee(a.loan)).amount, '280.00');
    await tx`SELECT public.reverse_loan_payment(${id},'Prueba de reverso')`; await refresh();
    assert.deepEqual(await fee(a.loan), { days_late: 4, amount: '560.00', amount_paid: '0.00', waived_amount: '0.00', status: 'open' });
    // Otra vez, ahora a un día en gracia: el cargo tiene un recibo revertido, así que queda en cero en vez de borrarse.
    await pay(a.loan, 6450, day(-5)); assert.equal((await fee(a.loan)).amount, '0.00'); assert.equal((await fee(a.loan)).status, 'paid');
  }
  // 4. Un abono parcial no borra la mora: lo que sigue atrasado acumula hasta hoy.
  {
    const a = await makeLoan([-7, 30]); await refresh(); const id = await pay(a.loan, 3000, day(-5));
    assert.deepEqual(await fee(a.loan), { days_late: 4, amount: '560.00', amount_paid: '0.00', waived_amount: '0.00', status: 'open' });
    assert.equal(Number((await audit(id)).lateFeeRemoved), 0); assert.equal((await unpaid(a.loan))[0], '1:3000.00:overdue');
    // El segundo pago, también con fecha anterior, completa la cuota.
    await pay(a.loan, 3450, day(-5)); assert.equal(await fee(a.loan), null);
  }
  // 5. Con otra cuota también vencida, solo cuentan los días de la que sigue sin pagar.
  {
    const a = await makeLoan([-20, -5, 30]); await refresh(); assert.equal((await fee(a.loan)).days_late, 17);
    // Hace 7 días iban 10 días de mora (1,400). La segunda cuota lleva 2 días pasada su gracia.
    const id = await pay(a.loan, 7850, day(-7));
    assert.deepEqual(await fee(a.loan), { days_late: 12, amount: '1680.00', amount_paid: '1400.00', waived_amount: '0.00', status: 'open' });
    // Al revertir vuelven los 17 días, aunque la otra cuota haya seguido acumulando.
    await tx`SELECT public.reverse_loan_payment(${id},'Prueba de reverso')`; await refresh();
    assert.deepEqual(await fee(a.loan), { days_late: 17, amount: '2380.00', amount_paid: '0.00', waived_amount: '0.00', status: 'open' });
  }
  // 5b. Reverso dos días después del registro, con otra cuota atrasada, sin otra, y con el cargo borrado.
  for (const [dues, amount, paidOn, expected] of [[[-20, -5, 30], 7850, -7, 19], [[-7, 30], 6730, -2, 6], [[-7, 30], 6450, -5, 6]]) {
    const a = await makeLoan(dues); await refresh(); const id = await pay(a.loan, amount, day(paidOn));
    await asOwner();
    await tx`UPDATE public.installments SET due_date=due_date-2 WHERE loan_id=${a.loan}`;
    await tx`UPDATE public.late_fees SET accrued_through=accrued_through-2,assessed_on=assessed_on-2 WHERE loan_id=${a.loan}`;
    await asUser(admin); await refresh();
    await tx`SELECT public.reverse_loan_payment(${id},'Prueba de reverso')`; await refresh();
    assert.equal((await fee(a.loan)).days_late, expected); assert.equal((await fee(a.loan)).amount_paid, '0.00');
  }
  // 6. Un perdón posterior se respeta, también después de un reverso.
  {
    const a = await makeLoan([-7, 30]); await refresh();
    const [{ id: feeId }] = await tx`SELECT id FROM public.late_fees WHERE loan_id=${a.loan}`;
    await tx`SELECT public.waive_late_fee(${feeId},'Perdonada en la prueba')`;
    const id = await pay(a.loan, 6450, day(-5));
    assert.deepEqual(await fee(a.loan), { days_late: 4, amount: '560.00', amount_paid: '0.00', waived_amount: '560.00', status: 'waived' });
    await tx`SELECT public.reverse_loan_payment(${id},'Prueba de reverso')`; await refresh();
    assert.equal((await fee(a.loan)).status, 'waived');
  }
  // 7. Pagar todo con fecha anterior salda el financiamiento.
  {
    const a = await makeLoan([-7]); await refresh(); await pay(a.loan, 6450, day(-5));
    assert.equal((await tx`SELECT status::text FROM public.loans WHERE id=${a.loan}`)[0].status, 'paid_off');
  }
  // 8. Límites y permisos.
  {
    const a = await makeLoan([-7, 30]);
    await reject(sp => pay(a.loan, 100, day(1), { sp }), /PAID_ON_FUTURE/);
    await reject(sp => pay(a.loan, 100, day(-8), { sp }), /PAID_ON_TOO_OLD/);
    await asUser(cashier);
    await reject(sp => pay(a.loan, 100, day(-1), { sp }), /PAID_ON_FORBIDDEN/);
    await pay(a.loan, 100, today); // hoy no es una fecha anterior: cualquiera que registre pagos puede
    await asUser(admin);
    await reject(sp => pay(a.loan, 100, day(-1), { sp }), /PAID_ON_BEFORE_LAST_PAYMENT/);
    const b = await makeLoan([10], -3);
    await reject(sp => pay(b.loan, 100, day(-4), { sp }), /PAID_ON_BEFORE_LOAN/);
    // El mismo día que el último pago vigente sí se acepta; en el tope de 7 días también.
    const c = await makeLoan([-6, 30]); await pay(c.loan, 100, day(-7)); await pay(c.loan, 100, day(-7)); await pay(c.loan, 100, day(-2));
    await reject(sp => pay(c.loan, 100, day(-3), { sp }), /PAID_ON_BEFORE_LAST_PAYMENT/);
  }
  // 9. Reintento con la misma llave: mismo pago solo si la fecha es la misma.
  {
    const a = await makeLoan([-1, 30]); const key = randomUUID(); const id = await pay(a.loan, 100, day(-1), { key });
    assert.equal(await pay(a.loan, 100, day(-1), { key }), id);
    await reject(sp => pay(a.loan, 100, null, { key, sp }), /IDEMPOTENCY_KEY_REUSED/);
    const other = randomUUID(); const plain = await pay(a.loan, 100, null, { key: other });
    assert.equal(await pay(a.loan, 100, today, { key: other }), plain); assert.equal((await paymentRow(plain)).paid_on, null);
  }
  // 10. Promesa para ayer, cumplida ayer y registrada hoy. Lo pagado antes de prometer no cuenta.
  {
    const a = await makeLoan([-7, 30]); await asOwner();
    await tx`INSERT INTO public.payment_promises(tenant_id,customer_id,amount,promised_date,created_by,created_by_name,created_at) VALUES(${tenant},${a.customer},1000,${day(-1)},${admin},'Prueba',now()-interval '3 days')`;
    await asUser(admin);
    const status = async () => (await tx`SELECT status FROM public.payment_promise_status WHERE customer_id=${a.customer}`)[0].status;
    await pay(a.loan, 1000, day(-5)); assert.equal(await status(), 'broken');
    await pay(a.loan, 1000, day(-1)); assert.equal(await status(), 'kept');
  }
  // 11. Con la llave exigida para perdonar mora, quitarla con una fecha también la pide; si no quita mora, no.
  {
    const a = await makeLoan([-7, 30]), b = await makeLoan([-1, 30]); await refresh(); await asOwner();
    await tx`INSERT INTO public.security_key_policies(tenant_id,enforced,actions) VALUES(${tenant},true,ARRAY['late_fees.waive'])`;
    await asUser(admin);
    await reject(sp => pay(a.loan, 6450, day(-5), { sp }), /SECURITY_KEY_REQUIRED:late_fees\.waive/);
    assert.equal((await fee(a.loan)).amount, '560.00'); await pay(b.loan, 6450, day(-1));
    await asOwner(); await tx`DELETE FROM public.security_key_policies WHERE tenant_id=${tenant}`; await asUser(admin);
  }
  // 12. Modelo de cargo único: se quita el de la cuota que ese día seguía en gracia, y vuelve si queda atrasada.
  {
    await asOwner(); await tx`UPDATE public.financing_settings SET late_fee_model='single_per_installment',late_fee_percent=5 WHERE tenant_id=${tenant}`;
    const a = await makeLoan([-7, 30]), b = await makeLoan([-7, 30]); await refresh(); assert.equal((await fee(a.loan)).amount, '322.50');
    await pay(a.loan, 6450, day(-5)); assert.equal(await fee(a.loan), null);
    await pay(b.loan, 450, day(-5)); assert.equal((await fee(b.loan)).amount, '300.00');
    // Con el recibo de un pago revertido el cargo no se puede borrar: se deja en cero y no se cobra.
    const c = await makeLoan([-7, 30]); await refresh(); const first = await pay(c.loan, 6772.5);
    await tx`SELECT public.reverse_loan_payment(${first},'Prueba de reverso')`; assert.equal((await fee(c.loan)).amount, '322.50');
    const second = await pay(c.loan, 6450, day(-5));
    assert.deepEqual(await unpaid(c.loan), ['1:6450.00:paid', '2:0.00:pending']); assert.equal((await fee(c.loan)).amount, '0.00');
    await tx`SELECT public.reverse_loan_payment(${second},'Prueba de reverso')`; await refresh(); assert.equal((await fee(c.loan)).amount, '322.50');
    await pay(c.loan, 450, day(-5)); assert.deepEqual(await fee(c.loan), { days_late: null, amount: '300.00', amount_paid: '0.00', waived_amount: '0.00', status: 'open' });
  }
  // Los pagos sin fecha siguen entrando por la firma anterior (código que todavía no se ha actualizado).
  {
    const a = await makeLoan([30]);
    const [{ id }] = await tx`SELECT public.record_loan_payment_with_evidence(p_loan_id=>${a.loan},p_amount=>100,p_idempotency_key=>${randomUUID()},p_payment_method=>'cash',p_reference=>NULL,p_evidence_image=>${image},p_signed_receipt_attested=>true) AS id`;
    assert.equal((await paymentRow(id)).paid_on, null); assert.equal(await audit(id), null);
  }
  const [{ bad }] = await tx`SELECT count(*)::integer AS bad FROM public.late_fees WHERE tenant_id=${tenant} AND amount_paid+waived_amount>amount`; assert.equal(bad, 0);
  throw rollback;
}); } catch (e) { if (e !== rollback) throw e; }
assert.equal((await sql`SELECT id FROM public.tenants WHERE id=${tenant}`).length, 0);
console.log('Paid-on date passed: late fees as of the payment day, punctuality, promises, cash stays on the recording day, limits, permissions, security key, retries and exact reversal.');
} finally { await sql.end({ timeout: 5 }); }
