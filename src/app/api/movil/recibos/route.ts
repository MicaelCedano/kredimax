import { getMobileAccess, lastValidPage, mobileAccessError, mobileJson, pageCount } from "@/lib/mobile/access.server";
import { parseReceiptFilters, RECEIPT_METHODS } from "@/modules/payments/receipt-filters";

export const runtime = "nodejs";
const PAGE_SIZE = 25;
type Receipt = { receiptNumber: string | null; hasEvidence: boolean; id: string; amount: string; receivedAt: string; method: string; type: string; reference: string | null; reversedAt: string | null; customerId: string; customerName: string; contract: string; photoUpdatedAt: string | null };
type ReceiptResult = { count: number; summary: { registered: number; reversed: number; registeredAmount: string; reversedAmount: string }; rows: Receipt[] };

/** Vouchers de clientes con los mismos filtros que /recibos en la web. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "payments.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu usuario no tiene permiso para consultar los comprobantes.");
  const filters = parseReceiptFilters(Object.fromEntries(new URL(request.url).searchParams));
  if (filters.invalid) return mobileJson({ error: "Revisa los filtros: selecciona opciones válidas y una fecha final igual o posterior a la inicial." }, 400);
  const { result, page } = await lastValidPage(filters.page, PAGE_SIZE, (number) => access.supabase.rpc("tenant_receipt_page", {
    p_tenant_id: access.membership.tenant_id, p_search: filters.q, p_status: filters.status, p_type: filters.type, p_method: filters.method, p_branch_id: filters.branch || null,
    p_customer_id: filters.customer || null, p_from: filters.from || null, p_to: filters.to || null, p_page: number, p_page_size: PAGE_SIZE,
  }), (response) => (response.data as ReceiptResult | null)?.count);
  const data = result.data as ReceiptResult | null;
  if (result.error || !data) return mobileJson({ error: "No se pudieron consultar los comprobantes. Inténtalo de nuevo." }, 503);
  return mobileJson({
    count: data.count, page, pages: pageCount(data.count, PAGE_SIZE), summary: { registered: data.summary.registered, reversed: data.summary.reversed, registeredAmount: String(data.summary.registeredAmount) },
    items: data.rows.map((row) => ({
      id: row.id, number: row.receiptNumber, customerId: row.customerId, customerName: row.customerName, photoVersion: row.photoUpdatedAt, amount: String(row.amount), receivedAt: row.receivedAt,
      type: row.type === "down_payment" ? "Inicial" : "Pago de cuotas", method: RECEIPT_METHODS[row.method as keyof typeof RECEIPT_METHODS] ?? row.method, contract: row.contract,
      reference: row.reference, reversed: Boolean(row.reversedAt), hasEvidence: row.hasEvidence,
    })),
  });
}
