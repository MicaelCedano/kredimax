import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type PortalReceipt = {
  company: string; receiptNumber: string | null; paymentId: string; paidAt: string; paidOn?: string | null; amount: number; method: string; reference: string | null;
  kind: "installment" | "down_payment"; customerName: string; cedula: string; contractNumber: string | null; device: string;
  lateFee: number; capital: { extra: number; savedInterest: number; remainingAfter: number } | null;
  installments: { sequence: number; dueDate: string; amount: number }[];
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (value: string | number | null | undefined) => Number(value ?? 0);

/** Recibo de un pago del cliente. Devuelve null si no existe, está revertido o no es de este cliente. */
export async function loadPortalReceipt(customerId: string, paymentId: string): Promise<PortalReceipt | null> {
  if (!uuid.test(paymentId)) return null;
  const admin = createSupabaseAdminClient();
  const { data: payment } = await admin.from("payments")
    .select("id,tenant_id,loan_id,receipt_number,amount,received_at,paid_on,payment_method,reference,payment_type,reversed_at").eq("id", paymentId).maybeSingle();
  if (!payment || payment.reversed_at) return null;
  const { data: loan } = await admin.from("loans").select("id,customer_id,contract_id,device_id").eq("tenant_id", payment.tenant_id).eq("id", payment.loan_id).maybeSingle();
  if (!loan || loan.customer_id !== customerId) return null;

  const [customer, contract, device, tenant, allocations, lateFees, capital] = await Promise.all([
    admin.from("customers").select("full_name,identity_number").eq("id", customerId).maybeSingle(),
    admin.from("credit_contracts").select("contract_number").eq("tenant_id", payment.tenant_id).eq("id", loan.contract_id).maybeSingle(),
    admin.from("devices").select("brand,model").eq("tenant_id", payment.tenant_id).eq("id", loan.device_id).maybeSingle(),
    admin.from("tenants").select("name").eq("id", payment.tenant_id).maybeSingle(),
    admin.from("payment_allocations").select("installment_id,amount").eq("tenant_id", payment.tenant_id).eq("payment_id", payment.id),
    admin.from("payment_late_fee_allocations").select("amount").eq("tenant_id", payment.tenant_id).eq("payment_id", payment.id),
    admin.from("loan_capital_reductions").select("extra_amount,saved_interest,remaining_after").eq("tenant_id", payment.tenant_id).eq("payment_id", payment.id).maybeSingle(),
  ]);
  if (!customer.data || allocations.error || lateFees.error) return null;
  const ids = (allocations.data ?? []).map((row) => row.installment_id);
  const installments = ids.length ? await admin.from("installments").select("id,sequence,due_date").eq("tenant_id", payment.tenant_id).in("id", ids) : { data: [], error: null };
  if (installments.error) return null;
  const byId = new Map((installments.data ?? []).map((row) => [row.id, row]));

  return {
    company: tenant.data?.name ?? "KrediMax", receiptNumber: payment.receipt_number, paymentId: payment.id, paidAt: payment.received_at, paidOn: payment.paid_on,
    amount: num(payment.amount), method: payment.payment_method, reference: payment.reference,
    kind: payment.payment_type === "down_payment" ? "down_payment" : "installment",
    customerName: customer.data.full_name, cedula: customer.data.identity_number ?? "",
    contractNumber: contract.data?.contract_number ?? null, device: device.data ? `${device.data.brand} ${device.data.model}`.trim() : "Equipo",
    lateFee: (lateFees.data ?? []).reduce((sum, row) => sum + num(row.amount), 0),
    capital: capital.data ? { extra: num(capital.data.extra_amount), savedInterest: num(capital.data.saved_interest), remainingAfter: num(capital.data.remaining_after) } : null,
    installments: (allocations.data ?? []).flatMap((row) => {
      const inst = byId.get(row.installment_id);
      return inst ? [{ sequence: inst.sequence, dueDate: inst.due_date, amount: num(row.amount) }] : [];
    }).sort((a, b) => a.sequence - b.sequence),
  };
}
