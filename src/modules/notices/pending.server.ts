import { addIsoCalendarDays, isoDateInTimeZone } from "@/lib/business-date";
import { loadAllPages } from "@/lib/pagination/load-all-pages";
import type { getTenantAccess } from "@/lib/security/tenant-access";
import { buildNoticeEvents, UPCOMING_DAYS, type PendingFee, type PendingInstallment, type PendingNotice } from "./pending";

type Access = Extract<Awaited<ReturnType<typeof getTenantAccess>>, { ok: true }>;
const CHUNK = 100;
export const NO_REPLY_AFTER_HOURS = 24;

function chunks<T>(items: T[]) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

export type SentNotice = { id: string; customerId: string; customerName: string; templateKey: string; eventKind: string | null; sentAt: string; sentByName: string | null; replyStatus: "replied" | "no_reply" | null; replyNote: string | null; replyAt: string | null; replyByName: string | null };

/** Clientes con aviso pendiente (por vencer, vencido o mora) y constancias de envíos recientes. Falla de forma explícita. */
export async function loadNoticeBoard(access: Access) {
  const tenantId = access.membership.tenant_id;
  const today = isoDateInTimeZone(new Date());
  const limit = addIsoCalendarDays(today, UPCOMING_DAYS);
  await access.supabase.rpc("refresh_late_fees", { p_tenant_id: tenantId });

  const installmentRows = await loadAllPages(async (from, to) => await access.supabase.from("installments").select("id,loan_id,due_date,amount_due,amount_paid,status")
    .eq("tenant_id", tenantId).in("status", ["pending", "partial", "overdue"]).lte("due_date", limit).order("id").range(from, to));
  const feeRows = await loadAllPages(async (from, to) => await access.supabase.from("late_fees").select("installment_id,loan_id,amount,amount_paid,waived_amount")
    .eq("tenant_id", tenantId).eq("status", "open").order("id").range(from, to));

  const loanIds = [...new Set([...installmentRows.map((r) => r.loan_id), ...feeRows.map((r) => r.loan_id)])];
  const loans = (await Promise.all(chunks(loanIds).map(async (ids) => {
    const { data, error } = await access.supabase.from("loans").select("id,customer_id,contract_id").eq("tenant_id", tenantId).eq("status", "active").in("id", ids);
    if (error) throw error;
    return data ?? [];
  }))).flat();
  const customerOfLoan = new Map(loans.map((loan) => [loan.id, loan.customer_id as string]));
  const customerIds = [...new Set(loans.map((loan) => loan.customer_id as string))];
  const contractPhoneByLoan = await loadContractPhones(access, loans.map((loan) => ({ id: loan.id as string, contractId: loan.contract_id as string })));

  const customers = (await Promise.all(chunks(customerIds).map(async (ids) => {
    const { data, error } = await access.supabase.from("customers").select("id,full_name,phone").eq("tenant_id", tenantId).in("id", ids);
    if (error) throw error;
    return data ?? [];
  }))).flat();
  const customerById = new Map(customers.map((c) => [c.id as string, { name: c.full_name as string, phone: (c.phone as string | null) ?? null }]));

  const noticeRows = (await Promise.all(chunks(customerIds).map(async (ids) => {
    const { data, error } = await access.supabase.from("whatsapp_notices").select("id,customer_id,installment_id,event_kind,status")
      .eq("tenant_id", tenantId).not("installment_id", "is", null).in("customer_id", ids);
    if (error) throw error;
    return data ?? [];
  }))).flat();

  const installments: PendingInstallment[] = installmentRows.flatMap((r) => {
    const customerId = customerOfLoan.get(r.loan_id);
    return customerId && customerById.has(customerId) ? [{ id: r.id, loanId: r.loan_id, customerId, dueDate: r.due_date, amountDue: String(r.amount_due), amountPaid: String(r.amount_paid), status: r.status }] : [];
  });
  const fees: PendingFee[] = feeRows.flatMap((r) => {
    const customerId = customerOfLoan.get(r.loan_id);
    return customerId && customerById.has(customerId) ? [{ installmentId: r.installment_id, loanId: r.loan_id, customerId, amount: String(r.amount), amountPaid: String(r.amount_paid), waivedAmount: String(r.waived_amount) }] : [];
  });
  const notices: PendingNotice[] = noticeRows.map((r) => ({ id: r.id, customerId: r.customer_id, installmentId: r.installment_id, eventKind: r.event_kind, status: r.status }));
  const events = buildNoticeEvents({ today, installments, fees, notices });

  const cols = "id,customer_id,template_key,event_kind,sent_at,sent_by_name,reply_status,reply_note,reply_at,reply_by_name";
  const cutoffIso = new Date(Date.now() - NO_REPLY_AFTER_HOURS * 3600_000).toISOString();
  const [sentResult, unansweredResult] = await Promise.all([
    access.supabase.from("whatsapp_notices").select(cols).eq("tenant_id", tenantId).eq("status", "sent").order("sent_at", { ascending: false }).limit(200),
    // Sin respuesta se consulta aparte para que no dependa del tope de 200 del historial.
    access.supabase.from("whatsapp_notices").select(cols).eq("tenant_id", tenantId).eq("status", "sent")
      .or(`reply_status.eq.no_reply,and(reply_status.is.null,sent_at.lt.${cutoffIso})`).order("sent_at", { ascending: false }).limit(200),
  ]);
  if (sentResult.error) throw sentResult.error;
  if (unansweredResult.error) throw unansweredResult.error;
  const sentRows = sentResult.data ?? [];
  const unansweredRows = unansweredResult.data ?? [];
  const missing = [...new Set([...sentRows, ...unansweredRows].map((r) => r.customer_id as string).filter((id) => !customerById.has(id)))];
  for (const ids of chunks(missing)) {
    const { data } = await access.supabase.from("customers").select("id,full_name,phone").eq("tenant_id", tenantId).in("id", ids);
    for (const c of data ?? []) customerById.set(c.id as string, { name: c.full_name as string, phone: (c.phone as string | null) ?? null });
  }
  const toNotice = (r: (typeof sentRows)[number]): SentNotice => ({ id: r.id, customerId: r.customer_id, customerName: customerById.get(r.customer_id)?.name ?? "Cliente", templateKey: r.template_key, eventKind: r.event_kind, sentAt: r.sent_at as string, sentByName: r.sent_by_name, replyStatus: r.reply_status, replyNote: r.reply_note, replyAt: r.reply_at, replyByName: r.reply_by_name });
  const sent = sentRows.map(toNotice);
  const unanswered = unansweredRows.map(toNotice);
  return { today, events, customerById, contractPhoneByLoan, sent, unanswered };
}

/**
 * Teléfono del cliente tal como quedó en el contrato firmado (terms.applicant.phone), por préstamo.
 * Si la consulta falla, el préstamo no aparece en el mapa y el aviso no se compara con el contrato,
 * para no frenar la pantalla de avisos por esto.
 */
async function loadContractPhones(access: Access, loans: { id: string; contractId: string }[]) {
  const byLoan = new Map<string, string | null>();
  const contractIds = [...new Set(loans.map((loan) => loan.contractId).filter(Boolean))];
  const phoneByContract = new Map<string, string | null>();
  for (const ids of chunks(contractIds)) {
    const { data, error } = await access.supabase.from("credit_contracts").select("id,contract_phone:terms->applicant->>phone")
      .eq("tenant_id", access.membership.tenant_id).in("id", ids);
    if (error) return byLoan;
    for (const row of (data ?? []) as { id: string; contract_phone: string | null }[]) phoneByContract.set(row.id, row.contract_phone ?? null);
  }
  for (const loan of loans) if (phoneByContract.has(loan.contractId)) byLoan.set(loan.id, phoneByContract.get(loan.contractId) ?? null);
  return byLoan;
}
