import { isoDateInTimeZone } from "@/lib/business-date";
import { loadAllPages } from "@/lib/pagination/load-all-pages";
import type { getTenantAccess } from "@/lib/security/tenant-access";
import { buildNoticeVars, type NoticeInstallment, type NoticeLateFee, type NoticePayment } from "./build-vars";
import { mergeTemplates, type NoticeTemplate, type NoticeVars } from "./templates";

type Access = Extract<Awaited<ReturnType<typeof getTenantAccess>>, { ok: true }>;
type CustomerRef = { id: string; name: string };

export async function loadNoticeTemplates(access: Access): Promise<NoticeTemplate[]> {
  const { data } = await access.supabase.from("whatsapp_templates").select("key,name,body").eq("tenant_id", access.membership.tenant_id);
  return mergeTemplates((data ?? []) as NoticeTemplate[]);
}

/** Plantillas y variables ya calculadas para cada cliente. Si falla algo, el aviso sigue disponible con los datos que haya. */
export async function loadNoticeData(access: Access, customers: CustomerRef[], options: { loanId?: string } = {}) {
  const tenantId = access.membership.tenant_id;
  const templates = await loadNoticeTemplates(access);
  const vars: Record<string, NoticeVars> = {};
  if (!customers.length) return { templates, vars };
  const today = isoDateInTimeZone(new Date());
  const ids = customers.map((item) => item.id);

  const tenantResult = await access.supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle();
  const company = tenantResult.data?.name ?? "KrediMax";

  let loansQuery = access.supabase.from("loans").select("id,customer_id,contract_id").eq("tenant_id", tenantId).in("customer_id", ids).in("status", ["active", "paid_off"]);
  if (options.loanId) loansQuery = loansQuery.eq("id", options.loanId);
  const loansResult = await loansQuery.limit(1000);
  const loans = loansResult.data ?? [];
  const loanIds = loans.map((loan) => loan.id);
  const customerByLoan = new Map(loans.map((loan) => [loan.id, loan.customer_id]));

  type InstallmentRow = { loan_id: string; due_date: string; amount_due: string | number; amount_paid: string | number; status: string };
  type LateFeeRow = { loan_id: string; amount: string | number; amount_paid: string | number; waived_amount: string | number; status: string };
  let installments: InstallmentRow[] = [];
  let lateFees: LateFeeRow[] = [];
  let contractRows: { id: string; contract_number: string }[] = [];
  let paymentRows: { loan_id: string; amount: string | number; receipt_number: string | null; received_at: string; reversed_at: string | null }[] = [];
  if (loanIds.length) {
    try {
      // La mora se genera al consultar; se refresca para no depender de otra pantalla.
      await access.supabase.rpc("refresh_late_fees", { p_tenant_id: tenantId });
      const [contracts, paymentResult] = await Promise.all([
        access.supabase.from("credit_contracts").select("id,contract_number").eq("tenant_id", tenantId).in("id", loans.map((loan) => loan.contract_id)),
        access.supabase.from("payments").select("loan_id,amount,receipt_number,received_at,reversed_at").eq("tenant_id", tenantId).in("loan_id", loanIds).is("reversed_at", null).order("received_at", { ascending: false }).limit(1000),
      ]);
      contractRows = contracts.data ?? [];
      paymentRows = paymentResult.data ?? [];
      installments = await loadAllPages<InstallmentRow>(async (from, to) => await access.supabase.from("installments").select("loan_id,due_date,amount_due,amount_paid,status").eq("tenant_id", tenantId).in("loan_id", loanIds).in("status", ["pending", "partial", "overdue"]).order("id").range(from, to));
      lateFees = await loadAllPages<LateFeeRow>(async (from, to) => await access.supabase.from("late_fees").select("loan_id,amount,amount_paid,waived_amount,status").eq("tenant_id", tenantId).in("loan_id", loanIds).eq("status", "open").order("id").range(from, to));
    } catch { /* el aviso sigue disponible con los datos que se hayan podido leer */ }
  }

  const contractById = new Map(contractRows.map((row) => [row.id, row.contract_number]));
  const contractByLoan = new Map(loans.flatMap((loan) => { const number = contractById.get(loan.contract_id); return number ? [[loan.id, number] as [string, string]] : []; }));

  for (const customer of customers) {
    const own = (loanId: string) => customerByLoan.get(loanId) === customer.id;
    vars[customer.id] = buildNoticeVars({
      name: customer.name, company, today, contractByLoan,
      installments: installments.filter((row) => own(row.loan_id)).map((row): NoticeInstallment => ({ loanId: row.loan_id, dueDate: row.due_date, amountDue: String(row.amount_due), amountPaid: String(row.amount_paid), status: row.status })),
      lateFees: lateFees.filter((row) => own(row.loan_id)).map((row): NoticeLateFee => ({ loanId: row.loan_id, amount: String(row.amount), amountPaid: String(row.amount_paid), waivedAmount: String(row.waived_amount), status: row.status })),
      payments: paymentRows.filter((row) => own(row.loan_id)).map((row): NoticePayment => ({ loanId: row.loan_id, amount: String(row.amount), receiptNumber: row.receipt_number, receivedAt: row.received_at, reversedAt: row.reversed_at })),
    });
  }
  return { templates, vars };
}
