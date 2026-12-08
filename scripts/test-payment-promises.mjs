import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import postgres from "postgres";

// DATABASE_URL overrides .env.local; either way only a local database is accepted.
const envFile = new URL("../.env.local", import.meta.url);
const line = !process.env.DATABASE_URL && existsSync(envFile) ? readFileSync(envFile, "utf8").split(/\r?\n/).find((row) => row.startsWith("DATABASE_URL=")) : null;
const url = new URL(process.env.DATABASE_URL ?? line.slice(13).trim().replace(/^['"]|['"]$/g, ""));
if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("Local database required.");
const sql = postgres(url.toString(), { max: 1, prepare: false });
const tenant = randomUUID(), otherTenant = randomUUID(), admin = randomUUID(), cashier = randomUUID(), reader = randomUUID(), outsider = randomUUID();
const branch = randomUUID(), otherBranch = randomUUID();
const rollback = new Error("ROLLBACK_PROMISE_FIXTURE");
try {
  try {
    await sql.begin(async (tx) => {
      for (const user of [admin, cashier, reader, outsider]) await tx`INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data) VALUES(${user},'authenticated','authenticated',${`${user}@example.test`},'',now(),now(),now(),'{}','{}')`;
      await tx`INSERT INTO public.tenants(id,name) VALUES(${tenant},'Disposable promises'),(${otherTenant},'Disposable outside tenant')`;
      await tx`INSERT INTO public.branches(id,tenant_id,name,code,active) VALUES(${branch},${tenant},'Home','HOME',true),(${otherBranch},${tenant},'Other','OTHER',true)`;
      for (const [user, role] of [[admin, "tenant_admin"], [cashier, "cashier"], [reader, "auditor"]]) await tx`INSERT INTO public.tenant_memberships(tenant_id,user_id,role,branch_id) VALUES(${tenant},${user},${role},${branch})`;
      await tx`INSERT INTO public.tenant_memberships(tenant_id,user_id,role) VALUES(${otherTenant},${outsider},'tenant_admin')`;

      let index = 0;
      const addCustomer = async (scope, days) => {
        const customer = randomUUID(), device = randomUUID(), contract = randomUUID(), loan = randomUUID(), n = index++;
        await tx`INSERT INTO public.customers(id,tenant_id,branch_id,full_name,identity_number,phone) VALUES(${customer},${tenant},${scope},${`Promise ${n}`},${`991-000000${n}-1`},${`809-556-000${n}`})`;
        await tx`INSERT INTO public.devices(id,tenant_id,branch_id,imei,brand,model) VALUES(${device},${tenant},${scope},${`991123${String(n).padStart(9, "0")}`},'Test','Fixture')`;
        await tx`INSERT INTO public.credit_contracts(id,tenant_id,branch_id,customer_id,contract_number,terms) VALUES(${contract},${tenant},${scope},${customer},${`PRM-${contract}`},'{}')`;
        await tx`INSERT INTO public.loans(id,tenant_id,branch_id,customer_id,contract_id,device_id,status,sale_price,down_payment,principal,interest_rate,installment_count,calculation_strategy) VALUES(${loan},${tenant},${scope},${customer},${contract},${device},'active',1000,300,700,0,1,'promise-fixture')`;
        const installment = randomUUID();
        await tx`INSERT INTO public.installments(id,tenant_id,loan_id,sequence,due_date,amount_due,amount_paid,status) VALUES(${installment},${tenant},${loan},1,(now() AT TIME ZONE 'America/Santo_Domingo')::date+${days}::integer,500,0,'pending')`;
        return { customer, loan, installment };
      };
      const first = await addCustomer(branch, -5);
      const second = await addCustomer(branch, -3);
      const remote = await addCustomer(otherBranch, -2);

      const asUser = async (user) => {
        await tx.unsafe("SET LOCAL ROLE authenticated");
        await tx`SELECT set_config('request.jwt.claim.sub',${user},true),set_config('request.jwt.claims',${JSON.stringify({ sub: user, aal: "aal1" })},true)`;
      };
      // Fixture writes run as the database owner, with the claims of someone allowed to make them.
      const asOwner = async (user) => { await asUser(user); await tx.unsafe("RESET ROLE"); };
      const [{ today }] = await tx`SELECT (now() AT TIME ZONE 'America/Santo_Domingo')::date::text AS today`;
      const day = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
      const record = async (customer, amount, date, note = "") => (await tx`SELECT public.record_payment_promise(${tenant},${customer},${amount},${date}::text::date,${note}) AS result`)[0].result;
      const statuses = async (customer) => (await tx`SELECT status,amount::text,paid_amount::text FROM public.payment_promise_status WHERE customer_id=${customer} ORDER BY created_at`).map((row) => row.status);
      const page = async (status = "") => (await tx`SELECT public.customer_collection_page(${tenant},'',${status}) AS result`)[0].result;
      const pay = async (loan, amount, type = "installment") => {
        await tx.unsafe("RESET ROLE");
        const [{ id }] = await tx`INSERT INTO public.payments(tenant_id,loan_id,idempotency_key,amount,received_by,received_at,payment_type,payment_method) VALUES(${tenant},${loan},${randomUUID()},${amount},${cashier},clock_timestamp(),${type},'cash') RETURNING id`;
        await asUser(cashier);
        return id;
      };

      await asUser(cashier);
      assert.equal(await record(first.customer, 100, day(-1)), "invalid_date");
      assert.equal(await record(first.customer, 100, day(91)), "invalid_date");
      assert.equal(await record(first.customer, 0, today), "invalid_amount");
      assert.equal(await record(first.customer, 500.01, today), "exceeds_balance");
      assert.equal(await record(first.customer, 100, today, "x".repeat(501)), "invalid_note");
      assert.equal(await record(remote.customer, 100, today), "forbidden");

      assert.equal(await record(first.customer, 200, day(3)), "saved");
      assert.equal(await record(first.customer, 300, today, "Paga al salir del trabajo"), "saved");
      assert.deepEqual(await statuses(first.customer), ["cancelled", "pending"]);
      assert.equal((await page("promise_today")).count, 1);
      assert.equal((await page()).counts.promise_today, 1);
      const row = (await page()).rows.find((item) => item.id === first.customer);
      assert.equal(row.promiseStatus, "pending"); assert.equal(Number(row.promiseAmount), 300); assert.equal(row.promiseDate, today);

      await asOwner(admin);
      await tx`INSERT INTO public.late_fees(tenant_id,loan_id,installment_id,base_amount,percent,grace_days,amount,assessed_on) VALUES(${tenant},${first.loan},${first.installment},500,10,0,50,${today}::text::date)`;
      await asUser(cashier);
      assert.equal(await record(first.customer, 550.01, today), "exceeds_balance");
      assert.equal(await record(first.customer, 550, today), "saved", "open late fees can be promised");
      assert.equal(await record(first.customer, 300, today), "saved");

      await pay(first.loan, 100);
      await pay(first.loan, 300, "down_payment");
      assert.deepEqual(await statuses(first.customer), ["cancelled", "cancelled", "cancelled", "pending"]);
      const payment = await pay(first.loan, 200);
      assert.deepEqual(await statuses(first.customer), ["cancelled", "cancelled", "cancelled", "kept"]);
      assert.equal((await page("promise_today")).count, 0);
      await asOwner(admin);
      await tx`UPDATE public.payments SET reversed_at=now(),reversed_by=${admin},reversal_reason='Prueba' WHERE id=${payment}`;
      await asUser(cashier);
      assert.deepEqual(await statuses(first.customer), ["cancelled", "cancelled", "cancelled", "pending"]);

      // A past promise cannot be recorded through the function, so age one as the owner.
      await tx.unsafe("RESET ROLE");
      await tx`INSERT INTO public.payment_promises(tenant_id,customer_id,amount,promised_date,created_by,created_by_name,created_at) VALUES(${tenant},${second.customer},100,${day(-1)}::text::date,${cashier},'Cajero',now()-interval '3 days')`;
      await asUser(cashier);
      assert.deepEqual(await statuses(second.customer), ["broken"]);
      assert.equal((await page("promise_broken")).count, 1);
      await pay(second.loan, 100);
      assert.deepEqual(await statuses(second.customer), ["broken"], "a late payment does not keep the promise");
      assert.equal(await record(second.customer, 100, day(2)), "saved");
      assert.deepEqual(await statuses(second.customer), ["broken", "pending"]);
      assert.equal((await page("promise_broken")).count, 0);

      const expectDenied = async (operation) => { let rejected = false; try { await tx.savepoint(operation); } catch (error) { assert.equal(error.code, "42501"); rejected = true; } assert.ok(rejected); };
      await expectDenied((sp) => sp`UPDATE public.payment_promises SET amount=1 WHERE customer_id=${first.customer}`);
      await expectDenied((sp) => sp`DELETE FROM public.payment_promises WHERE customer_id=${first.customer}`);

      await asUser(admin);
      assert.equal(await record(remote.customer, 100, today), "saved");
      await asUser(cashier);
      assert.equal((await statuses(remote.customer)).length, 0, "other branch is hidden");
      assert.equal((await page("promise_today")).count, 1);
      await asUser(reader);
      assert.equal((await statuses(first.customer)).length, 4);
      assert.equal(await record(first.customer, 100, today), "forbidden");
      await asUser(outsider);
      assert.equal(await record(first.customer, 100, today), "forbidden");
      assert.equal((await tx`SELECT id FROM public.payment_promises WHERE tenant_id=${tenant}`).length, 0);
      await tx.unsafe("RESET ROLE");
      assert.equal((await tx`SELECT id FROM public.audit_logs WHERE tenant_id=${tenant} AND action='payment_promise.recorded'`).length, 6);
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  assert.equal((await sql`SELECT id FROM public.tenants WHERE id=${tenant}`).length, 0);
  console.log("Payment promise database checks passed: validation, replacement, kept/broken with reversals and late payments, collection filters, audit and tenant/branch/read-only isolation; fixtures rolled back.");
} finally { await sql.end({ timeout: 5 }); }
