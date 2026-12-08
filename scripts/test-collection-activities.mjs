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
const rollback = new Error("ROLLBACK_AGENDA_FIXTURE");
try {
  try {
    await sql.begin(async (tx) => {
      for (const user of [admin, cashier, reader, outsider]) await tx`INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data) VALUES(${user},'authenticated','authenticated',${`${user}@example.test`},'',now(),now(),now(),'{}','{}')`;
      await tx`INSERT INTO public.tenants(id,name) VALUES(${tenant},'Disposable agenda'),(${otherTenant},'Disposable outside tenant')`;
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
      const [{ today }] = await tx`SELECT (now() AT TIME ZONE 'America/Santo_Domingo')::date::text AS today`;
      const day = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
      const record = async (customer, note, followUp = null, kind = "call") => (await tx`SELECT public.record_collection_activity(${tenant},${customer},${kind},${note},${followUp}::text::date) AS result`)[0].result;
      const history = async (customer) => await tx`SELECT follow_up_date::text AS date,closed_at FROM public.collection_activities WHERE customer_id=${customer} ORDER BY created_at`;
      const page = async (status = "") => (await tx`SELECT public.customer_collection_page(${tenant},'',${status}) AS result`)[0].result;

      await asUser(cashier);
      assert.equal(await record(first.customer, "  "), "invalid_note");
      assert.equal(await record(first.customer, "x".repeat(501)), "invalid_note");
      assert.equal(await record(first.customer, "ok", null, "sms"), "invalid_kind");
      assert.equal(await record(first.customer, "ok", day(-1)), "invalid_date");
      assert.equal(await record(first.customer, "ok", day(91)), "invalid_date");
      assert.equal(await record(remote.customer, "ok"), "forbidden");

      assert.equal(await record(first.customer, "No contestó", day(2)), "saved");
      assert.equal((await page("follow_up")).count, 0, "a future follow-up is not due");
      assert.equal(await record(first.customer, "Pidió llamar hoy", today), "saved");
      assert.equal((await page("follow_up")).count, 1);
      assert.equal((await page()).rows.find((row) => row.id === first.customer).followUpDate, today);
      let rows = await history(first.customer);
      assert.ok(rows[0].closed_at); assert.equal(rows[1].closed_at, null);
      assert.equal(await record(first.customer, "Atendido"), "saved");
      assert.equal((await page("follow_up")).count, 0);
      assert.equal((await history(first.customer)).filter((row) => row.date && !row.closed_at).length, 0);

      await tx.unsafe("RESET ROLE");
      await tx`INSERT INTO public.collection_activities(tenant_id,customer_id,kind,note,follow_up_date,created_by,created_by_name) VALUES(${tenant},${second.customer},'visit','Atrasado',${day(-3)}::text::date,${cashier},'Cajero')`;
      await asUser(cashier);
      assert.equal((await page("follow_up")).count, 1, "a late follow-up stays due");

      const expectDenied = async (operation) => { let rejected = false; try { await tx.savepoint(operation); } catch (error) { assert.equal(error.code, "42501"); rejected = true; } assert.ok(rejected); };
      await expectDenied((sp) => sp`UPDATE public.collection_activities SET note='x' WHERE customer_id=${first.customer}`);
      await expectDenied((sp) => sp`DELETE FROM public.collection_activities WHERE customer_id=${first.customer}`);

      await asUser(admin);
      assert.equal(await record(remote.customer, "Otra sucursal", today), "saved");
      await asUser(cashier);
      assert.equal((await history(remote.customer)).length, 0, "other branch is hidden");
      await asUser(reader);
      assert.equal((await history(first.customer)).length, 3);
      assert.equal(await record(first.customer, "ok"), "forbidden");
      await asUser(outsider);
      assert.equal(await record(first.customer, "ok"), "forbidden");
      assert.equal((await tx`SELECT id FROM public.collection_activities WHERE tenant_id=${tenant}`).length, 0);
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  assert.equal((await sql`SELECT id FROM public.tenants WHERE id=${tenant}`).length, 0);
  console.log("Collection activity database checks passed: validation, follow-up due/closed, collection filter and tenant/branch/read-only isolation; fixtures rolled back.");
} finally { await sql.end({ timeout: 5 }); }
