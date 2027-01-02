import { centsToDecimal, decimalToCents } from "@/lib/format-money";
import { getMobileAccess, isUuid, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { resolveTenantAccess } from "@/lib/security/tenant-access";
import { formatPaidOn } from "@/modules/payments/paid-on";
import { RECEIPT_METHODS } from "@/modules/payments/receipt-filters";

export const runtime = "nodejs";
const evidenceLabels: Record<string, string> = { signed_cash_receipt: "Recibo firmado por el cliente", bank_transfer_voucher: "Voucher de transferencia" };

/** Un comprobante de pago, como /recibos/[paymentId] en la web. Solo consulta. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getMobileAccess(request, "payments.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu usuario no tiene permiso para consultar los comprobantes.");
  const { id } = await params;
  const missing = () => mobileJson({ error: "No encontramos ese comprobante." }, 404);
  const failed = () => mobileJson({ error: "No se pudo consultar el comprobante. Verifica el alcance de tu sucursal." }, 503);
  if (!isUuid(id)) return missing();
  const { supabase } = access;
  const tenantId = access.membership.tenant_id;
  const { data: payment, error } = await supabase.from("payments").select("id,receipt_number,loan_id,amount,currency,received_at,paid_on,payment_method,reference,payment_type,reversed_at,reversal_reason").eq("tenant_id", tenantId).eq("id", id).maybeSingle();
  if (error) return failed();
  if (!payment) return missing();
  const [loan, allocations, evidence, lateFees, capital, financing] = await Promise.all([
    supabase.from("loans").select("id,customer_id,contract_id").eq("tenant_id", tenantId).eq("id", payment.loan_id).maybeSingle(),
    supabase.from("payment_allocations").select("installment_id,amount").eq("tenant_id", tenantId).eq("payment_id", payment.id),
    supabase.from("payment_evidence").select("evidence_kind,created_at").eq("tenant_id", tenantId).eq("payment_id", payment.id).maybeSingle(),
    supabase.from("payment_late_fee_allocations").select("amount").eq("tenant_id", tenantId).eq("payment_id", payment.id),
    supabase.from("loan_capital_reductions").select("extra_amount,saved_interest,remaining_before,remaining_after,adjusted").eq("tenant_id", tenantId).eq("payment_id", payment.id).maybeSingle(),
    resolveTenantAccess(supabase, access.userId, tenantId, "financing.read"),
  ]);
  if (loan.error || allocations.error || lateFees.error || !loan.data) return failed();
  const rows = allocations.data ?? [];
  const [customer, contract, installments] = await Promise.all([
    supabase.from("customers").select("full_name,identity_number").eq("tenant_id", tenantId).eq("id", loan.data.customer_id).maybeSingle(),
    supabase.from("credit_contracts").select("contract_number").eq("tenant_id", tenantId).eq("id", loan.data.contract_id).maybeSingle(),
    rows.length ? supabase.from("installments").select("id,sequence,due_date").eq("tenant_id", tenantId).in("id", rows.map((row) => row.installment_id)) : Promise.resolve({ data: [], error: null }),
  ]);
  if (customer.error || contract.error || installments.error || !customer.data || !contract.data) return failed();
  const installmentOf = new Map((installments.data ?? []).map((row) => [row.id, row]));
  const lateFeeTotal = (lateFees.data ?? []).reduce((sum, row) => sum + decimalToCents(row.amount), 0n);
  const adjusted = Array.isArray(capital.data?.adjusted) ? (capital.data.adjusted as { before: string; after: string }[])[0] : undefined;
  return mobileJson({
    id: payment.id, number: payment.receipt_number, loanId: loan.data.id, canOpenLoan: financing.ok, customerId: loan.data.customer_id, customerName: customer.data.full_name, identity: customer.data.identity_number,
    contract: contract.data.contract_number, type: payment.payment_type === "down_payment" ? "Pago inicial" : payment.paid_on ? `Pago de cuota, pagó el ${formatPaidOn(payment.paid_on)}` : "Pago de cuota", amount: String(payment.amount), currency: payment.currency, receivedAt: payment.received_at, paidOn: payment.paid_on,
    method: RECEIPT_METHODS[payment.payment_method as keyof typeof RECEIPT_METHODS] ?? payment.payment_method, reference: payment.reference,
    reversal: payment.reversed_at ? { at: payment.reversed_at, reason: payment.reversal_reason || "Motivo registrado en la auditoría financiera." } : null,
    lateFee: lateFeeTotal > 0n ? centsToDecimal(lateFeeTotal) : null,
    capital: capital.data ? {
      extra: String(capital.data.extra_amount), savedInterest: String(capital.data.saved_interest), before: String(capital.data.remaining_before), after: String(capital.data.remaining_after),
      installment: adjusted ? { before: String(adjusted.before), after: String(adjusted.after) } : null,
    } : null,
    allocations: rows.map((row) => ({ id: row.installment_id, sequence: installmentOf.get(row.installment_id)?.sequence ?? null, dueDate: installmentOf.get(row.installment_id)?.due_date ?? null, amount: String(row.amount) }))
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0)),
    evidence: evidence.error ? { error: true } : evidence.data ? { error: false, label: evidenceLabels[evidence.data.evidence_kind] ?? "Comprobante adjunto", createdAt: evidence.data.created_at } : null,
  });
}
