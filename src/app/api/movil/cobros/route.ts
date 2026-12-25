import { isoDateInTimeZone } from "@/lib/business-date";
import { centsToDecimal, decimalToCents } from "@/lib/format-money";
import { getMobileAccess, mobileAccessError, mobileJson, pageParam } from "@/lib/mobile/access.server";
import { resolveTenantAccess } from "@/lib/security/tenant-access";

export const runtime = "nodejs";
const PAGE_SIZE = 50;
const methods: Record<string, string> = { cash: "Efectivo", bank_transfer: "Transferencia", card: "Tarjeta", other: "Otro" };
type OpenInstallment = { id: string; loanId: string; dueDate: string; amountDue: string; amountPaid: string; loanBalance: string | null; status: string; customerId: string; customerName: string | null; lateFeeBalance: string | null };

/** Cobros para consulta: indicadores, cuotas por cobrar e historial de pagos, como /cobros en la web. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "payments.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu rol no tiene permiso para consultar cobros.");
  const { supabase } = access;
  const tenantId = access.membership.tenant_id;
  const params = new URL(request.url).searchParams;
  const page = pageParam(params.get("pagina"));
  const paymentPage = pageParam(params.get("pagos"));

  // La web también pone la mora al día antes de mostrarla.
  await supabase.rpc("refresh_late_fees", { p_tenant_id: tenantId });
  const [installments, payments, summary, record] = await Promise.all([
    supabase.rpc("tenant_open_installment_page", { p_tenant_id: tenantId, p_page: page, p_page_size: PAGE_SIZE }),
    supabase.from("payments").select("id,loan_id,amount,received_at,payment_method,reference,reversed_at", { count: "exact" }).eq("tenant_id", tenantId)
      .order("received_at", { ascending: false }).range((paymentPage - 1) * PAGE_SIZE, paymentPage * PAGE_SIZE - 1),
    supabase.rpc("tenant_collections_summary", { p_tenant_id: tenantId }),
    resolveTenantAccess(supabase, access.userId, tenantId, "payments.record"),
  ]);
  const paymentRows = payments.data ?? [];
  const loanIds = [...new Set(paymentRows.map((row) => row.loan_id))];
  const loans = loanIds.length ? await supabase.from("loans").select("id,customer_id").eq("tenant_id", tenantId).in("id", loanIds) : { data: [], error: null };
  const customerIds = [...new Set((loans.data ?? []).map((loan) => loan.customer_id))];
  const customers = customerIds.length ? await supabase.from("customers").select("id,full_name").eq("tenant_id", tenantId).in("id", customerIds) : { data: [], error: null };
  if (installments.error || payments.error || summary.error || loans.error || customers.error) return mobileJson({ error: "No se pudieron consultar las cuotas o los pagos." }, 503);

  const open = installments.data as unknown as { count: number; rows: OpenInstallment[] } | null;
  const stats = (summary.data ?? {}) as Record<string, number | string>;
  const customerOf = new Map((loans.data ?? []).map((loan) => [loan.id, loan.customer_id as string]));
  const names = new Map((customers.data ?? []).map((row) => [row.id, row.full_name as string]));
  const today = isoDateInTimeZone(new Date());
  return mobileJson({
    canRecord: record.ok,
    stats: { open: Number(stats.openInstallments ?? 0), overdue: Number(stats.overdueInstallments ?? 0), overdueBalance: String(stats.overdueBalance ?? 0), lateFees: String(stats.lateFeeBalance ?? 0) },
    installments: {
      count: open?.count ?? 0, page, pages: Math.max(1, Math.ceil((open?.count ?? 0) / PAGE_SIZE)),
      items: (open?.rows ?? []).map((row) => ({
        id: row.id, customerId: row.customerId, customerName: row.customerName ?? "Cliente", dueDate: row.dueDate,
        due: row.amountDue, paid: row.amountPaid, balance: centsToDecimal(decimalToCents(row.amountDue) - decimalToCents(row.amountPaid)),
        lateFee: Number(row.lateFeeBalance ?? 0) > 0 ? row.lateFeeBalance : null, loanBalance: row.loanBalance,
        status: row.dueDate < today ? "overdue" : row.status,
      })),
    },
    payments: {
      count: payments.count ?? 0, page: paymentPage, pages: Math.max(1, Math.ceil((payments.count ?? 0) / PAGE_SIZE)),
      items: paymentRows.map((row) => ({
        id: row.id, customerName: names.get(customerOf.get(row.loan_id) ?? "") ?? "Cliente", amount: String(row.amount), receivedAt: row.received_at,
        method: methods[row.payment_method] ?? row.payment_method, reference: row.reference, reversed: Boolean(row.reversed_at),
      })),
    },
  });
}
