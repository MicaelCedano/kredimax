import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import sharp from 'sharp';
const line = process.env.DATABASE_URL ? `DATABASE_URL=${process.env.DATABASE_URL}` : readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/).find(x => x.startsWith('DATABASE_URL='));
const url = new URL(line.slice(13).trim().replace(/^['"]|['"]$/g, ''));
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw Error('Local database required');
const sql = postgres(url.toString(), { max: 1, prepare: false });
const tenant = randomUUID(), branch = randomUUID(), user = randomUUID(), customer = randomUUID();
const image = await sharp({ create: { width: 30, height: 40, channels: 3, background: 'white' } }).webp().toBuffer();
const rollback = Error('ROLLBACK_CAPITAL');
try { try { await sql.begin(async tx => {
  await tx`INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data) VALUES(${user},'authenticated','authenticated',${user + '@example.test'},'',now(),now(),now(),'{}','{}')`;
  await tx`INSERT INTO public.tenants(id,name) VALUES(${tenant},'Disposable capital test')`;
  await tx`INSERT INTO public.branches(id,tenant_id,name,code) VALUES(${branch},${tenant},'Home','C-HOME')`;
  await tx`INSERT INTO public.tenant_memberships(tenant_id,user_id,role,branch_id) VALUES(${tenant},${user},'tenant_admin',${branch})`;
  await tx`INSERT INTO public.customers(id,tenant_id,branch_id,full_name) VALUES(${customer},${tenant},${branch},'Capital test customer')`;
  const device = randomUUID(), contract = randomUUID(), loan = randomUUID();
  await tx`INSERT INTO public.devices(id,tenant_id,branch_id,imei,brand,model) VALUES(${device},${tenant},${branch},'990822000000001','Test','Capital')`;
  await tx`INSERT INTO public.credit_contracts(id,tenant_id,branch_id,customer_id,contract_number,terms) VALUES(${contract},${tenant},${branch},${customer},'C-1','{}')`;
  await tx`INSERT INTO public.loans(id,tenant_id,branch_id,customer_id,contract_id,device_id,status,sale_price,down_payment,principal,interest_rate,installment_count,calculation_strategy) VALUES(${loan},${tenant},${branch},${customer},${contract},${device},'active',100000,44000,56000,72,12,'capital-fixture')`;
  const ids = [];
  for (let seq = 1; seq <= 6; seq++) { const id = randomUUID(); ids.push(id); await tx`INSERT INTO public.installments(id,tenant_id,loan_id,sequence,due_date,amount_due) VALUES(${id},${tenant},${loan},${seq},current_date+(${(seq - 1) * 15 - 1}::integer),6450)`; }
  const asUser = async id => { await tx.unsafe('SET LOCAL ROLE authenticated'); await tx`SELECT set_config('request.jwt.claim.sub',${id},true),set_config('request.jwt.claims',${JSON.stringify({ sub: id, aal: 'aal1' })},true)`; };
  const reject = async (fn, pattern) => { let rejected = false; try { await tx.savepoint(fn); } catch (e) { assert.match(e.message, pattern); rejected = true; } assert.equal(rejected, true); };
  const pay = (sp, key, amount = 6450, capital = 10000) => sp`SELECT public.record_loan_payment_with_capital(${loan},${amount},${capital},${key},'cash','TEST-CAPITAL',${image},true) AS id`;
  const amounts = async () => (await tx`SELECT sequence,amount_due::text,amount_paid::text FROM public.installments WHERE loan_id=${loan} ORDER BY sequence`);
  await asUser(user);
  // Fuera del 15/30 no se acepta, y no queda ningún pago a medias.
  await tx.unsafe('RESET ROLE');
  await tx.unsafe('CREATE OR REPLACE FUNCTION app_private.is_capital_payment_day(p_day date) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT false $$');
  await asUser(user);
  await reject(sp => pay(sp, randomUUID()), /CAPITAL_ONLY_ON_PAYDAY/);
  assert.equal((await tx`SELECT count(*)::integer AS n FROM public.payments WHERE tenant_id=${tenant}`)[0].n, 0);
  await tx.unsafe('RESET ROLE');
  await tx.unsafe('CREATE OR REPLACE FUNCTION app_private.is_capital_payment_day(p_day date) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$');
  await asUser(user);
  // Demasiado grande / demasiado pequeño: se rechaza y se deshace todo.
  await reject(sp => pay(sp, randomUUID(), 6450, 40000), /CAPITAL_TOO_LARGE/);
  await reject(sp => pay(sp, randomUUID(), 6450, 1), /CAPITAL_TOO_SMALL/);
  // La cuota vencida debe quedar pagada.
  await reject(sp => pay(sp, randomUUID(), 3000, 10000), /CAPITAL_REQUIRES_CURRENT_PAID/);
  assert.equal((await tx`SELECT count(*)::integer AS n FROM public.payments WHERE tenant_id=${tenant}`)[0].n, 0);
  const key = randomUUID();
  const [{ id: payment }] = await pay(tx, key);
  assert.equal((await pay(tx, key))[0].id, payment); // reintento con la misma llave
  const rows = await amounts();
  assert.equal(rows[0].amount_paid, '6450.00');
  // 5 cuotas por 6,450 = 32,250. Interés ahorrado 10,000*72%*5/2/12 = 1,500. Nuevo total 20,750 => 4,150 c/u.
  for (const row of rows.slice(1)) { assert.equal(row.amount_due, '4150.00'); assert.equal(row.amount_paid, '0.00'); }
  const [reduction] = await tx`SELECT extra_amount::text,saved_interest::text,remaining_before::text,remaining_after::text FROM public.loan_capital_reductions WHERE payment_id=${payment}`;
  assert.deepEqual({ ...reduction }, { extra_amount: '10000.00', saved_interest: '1500.00', remaining_before: '32250.00', remaining_after: '20750.00' });
  assert.equal((await tx`SELECT amount::text FROM public.payments WHERE id=${payment}`)[0].amount, '16450.00');
  assert.equal((await tx`SELECT sum(amount)::text AS t FROM public.ledger_entries WHERE payment_id=${payment}`)[0].t, '16450.00');
  assert.equal((await tx`SELECT count(*)::integer AS n FROM public.payment_evidence WHERE payment_id=${payment}`)[0].n, 1);
  const [{ extras }] = await tx`SELECT public.tenant_dashboard_extras(${tenant}) AS extras`;
  assert.equal(extras.earnings.reduce((sum, row) => sum + Number(row.collected), 0), 16450);
  // Reintento con otro método o referencia no se acepta como el mismo pago.
  await reject(sp => sp`SELECT public.record_loan_payment_with_capital(${loan},6450,10000,${key},'bank_transfer','OTRA',${image},false)`, /IDEMPOTENCY_KEY_REUSED/);
  // Reverso: devuelve cuotas a su monto anterior y el pago a cero.
  await tx`SELECT public.reverse_loan_payment(${payment},'Prueba de reverso con capital')`;
  const restored = await amounts();
  for (const row of restored) { assert.equal(row.amount_due, '6450.00'); assert.equal(row.amount_paid, '0.00'); }
  assert.equal((await tx`SELECT sum(amount)::text AS t FROM public.ledger_entries WHERE payment_id=${payment}`)[0].t, '0.00');
  await reject(sp => sp`SELECT public.reverse_loan_payment(${payment},'Otra vez')`, /PAYMENT_ALREADY_REVERSED/);
  throw rollback;
}); } catch (e) { if (e !== rollback) throw e; }
assert.equal((await sql`SELECT id FROM public.tenants WHERE id=${tenant}`).length, 0);
console.log('Capital payment passed: only on payday, atomic rollback, installments recalculated, ledger matches cash received, idempotent retry, exact reversal.');
} finally { await sql.end({ timeout: 5 }); }
