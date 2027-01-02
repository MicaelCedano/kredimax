import { getContractBreakdownBySequence, quoteComponentCents } from "@/lib/contract-breakdown";
import { centsToDecimal, decimalToCents } from "@/lib/format-money";
import { getMobileAccess, isUuid, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { loadAllPages } from "@/lib/pagination/load-all-pages";
import { resolveTenantAccess } from "@/lib/security/tenant-access";
import { loadNoticeData } from "@/modules/notices/data.server";
import { formatPaidOn } from "@/modules/payments/paid-on";
import { RECEIPT_METHODS } from "@/modules/payments/receipt-filters";

export const runtime = "nodejs";
type InstallmentRow = { id: string; sequence: number; due_date: string; amount_due: string | number; amount_paid: string | number; status: string };
type PaymentRow = { id: string; amount: string | number; received_at: string; paid_on: string | null; payment_method: string; reference: string | null; payment_type: string; reversed_at: string | null };
const sumCents = <T,>(rows: T[], pick: (row: T) => bigint) => rows.reduce((total, row) => total + pick(row), 0n);
const optional = (value: bigint | null) => value === null ? null : centsToDecimal(value);

/** Estado de cuenta de un financiamiento: mismas cifras que /financiamientos/[id] en la web. Solo consulta. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getMobileAccess(request, "financing.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu usuario necesita permiso para consultar financiamientos.");
  const { id } = await params;
  if (!isUuid(id)) return mobileJson({ error: "No encontramos ese financiamiento." }, 404);
  const { supabase } = access;
  const tenantId = access.membership.tenant_id;
  const failed = () => mobileJson({ error: "No se pudo cargar el estado de cuenta. Verifica tu acceso a la sucursal e inténtalo de nuevo." }, 503);
  const { data: loan, error } = await supabase.from("loans").select("id,customer_id,contract_id,status,sale_price,down_payment,principal").eq("tenant_id", tenantId).eq("id", id).maybeSingle();
  if (error) return failed();
  if (!loan) return mobileJson({ error: "No encontramos ese financiamiento." }, 404);

  // La web también pone la mora al día antes de mostrarla.
  await supabase.rpc("refresh_late_fees", { p_tenant_id: tenantId });
  let installments: InstallmentRow[], payments: PaymentRow[];
  try {
    [installments, payments] = await Promise.all([
      loadAllPages<InstallmentRow>(async (from, to) => await supabase.from("installments").select("id,sequence,due_date,amount_due,amount_paid,status").eq("tenant_id", tenantId).eq("loan_id", loan.id).order("sequence").order("id").range(from, to)),
      loadAllPages<PaymentRow>(async (from, to) => await supabase.from("payments").select("id,amount,received_at,paid_on,payment_method,reference,payment_type,reversed_at").eq("tenant_id", tenantId).eq("loan_id", loan.id).order("received_at").order("id").range(from, to)),
    ]);
  } catch { return failed(); }
  const [fees, customer, contract, receipts, notify] = await Promise.all([
    supabase.from("late_fees").select("id,installment_id,base_amount,amount,amount_paid,waived_amount,status,percent,assessed_on,days_late").eq("tenant_id", tenantId).eq("loan_id", loan.id).gt("amount", 0).order("assessed_on").limit(500),
    supabase.from("customers").select("full_name,identity_number,phone").eq("tenant_id", tenantId).eq("id", loan.customer_id).maybeSingle(),
    supabase.from("credit_contracts").select("contract_number,terms").eq("tenant_id", tenantId).eq("id", loan.contract_id).maybeSingle(),
    resolveTenantAccess(supabase, access.userId, tenantId, "payments.read"),
    resolveTenantAccess(supabase, access.userId, tenantId, "customers.read"),
  ]);
  if (fees.error || customer.error || contract.error || !customer.data || !contract.data) return failed();

  const terms = contract.data.terms;
  const breakdown = getContractBreakdownBySequence(terms, installments);
  const scheduled = sumCents(installments, (row) => decimalToCents(row.amount_due));
  const applied = sumCents(installments, (row) => decimalToCents(row.amount_paid));
  const feeRows = fees.data ?? [];
  const lateFeeBalance = sumCents(feeRows, (fee) => decimalToCents(fee.amount) - decimalToCents(fee.amount_paid) - decimalToCents(fee.waived_amount));
  const sequenceOf = new Map(installments.map((row) => [row.id, row.sequence]));
  const active = payments.filter((row) => !row.reversed_at);
  const movements = payments.flatMap((payment) => {
    const receipt = {
      id: `${payment.id}-received`, paymentId: payment.id, at: payment.received_at, label: payment.payment_type === "down_payment" ? "Pago inicial recibido" : payment.paid_on ? `Pago recibido, pagó el ${formatPaidOn(payment.paid_on)}` : "Pago recibido",
      amount: String(payment.amount), method: RECEIPT_METHODS[payment.payment_method as keyof typeof RECEIPT_METHODS] ?? payment.payment_method, reference: payment.reference,
      status: payment.reversed_at ? "Revertido" : "Registrado",
    };
    return payment.reversed_at ? [receipt, { ...receipt, id: `${payment.id}-reversal`, at: payment.reversed_at, label: "Reverso compensatorio", amount: centsToDecimal(-decimalToCents(payment.amount)), status: "Reversado" }] : [receipt];
  }).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const notices = notify.ok ? await loadNoticeData(access, [{ id: loan.customer_id, name: customer.data.full_name }], { loanId: loan.id }) : null;
  const vars = notices?.vars[loan.customer_id];

  return mobileJson({
    id: loan.id, customerId: loan.customer_id, status: loan.status, contract: contract.data.contract_number,
    customer: { name: customer.data.full_name, identity: customer.data.identity_number, phone: customer.data.phone },
    balance: centsToDecimal(scheduled - applied), lateFeeBalance: feeRows.length ? centsToDecimal(lateFeeBalance) : null,
    paidCount: installments.filter((row) => row.status === "paid").length, progress: scheduled > 0n ? Math.min(100, Math.max(0, Number((applied * 100n) / scheduled))) : 0,
    summary: {
      salePrice: String(loan.sale_price), downPayment: String(loan.down_payment), principal: String(loan.principal), scheduled: centsToDecimal(scheduled), applied: centsToDecimal(applied),
      initialReceived: centsToDecimal(sumCents(active.filter((row) => row.payment_type === "down_payment"), (row) => decimalToCents(row.amount))), netReceived: centsToDecimal(sumCents(active, (row) => decimalToCents(row.amount))),
      interest: optional(quoteComponentCents(terms, "baseInterest", "interest")), legalExpenses: optional(quoteComponentCents(terms, "legalExpenses", "legalExpenses")), adjustment: optional(quoteComponentCents(terms, "proposedAdjustment", "proposedAdjustment")),
    },
    installments: installments.map((row) => {
      const parts = breakdown.get(row.sequence);
      return {
        id: row.id, sequence: row.sequence, dueDate: row.due_date, due: String(row.amount_due), paid: String(row.amount_paid), balance: centsToDecimal(decimalToCents(row.amount_due) - decimalToCents(row.amount_paid)), status: row.status,
        parts: parts ? { principal: centsToDecimal(parts.principal), interest: centsToDecimal(parts.interest), legalExpenses: centsToDecimal(parts.legalExpenses), adjustment: centsToDecimal(parts.adjustment) } : null,
      };
    }),
    lateFees: feeRows.map((fee) => ({
      id: fee.id, sequence: sequenceOf.get(fee.installment_id) ?? null, assessedOn: fee.assessed_on, base: String(fee.base_amount), percent: Number(fee.percent), daysLate: fee.days_late,
      amount: String(fee.amount), paid: String(fee.amount_paid), waived: String(fee.waived_amount), status: fee.status,
    })),
    movements, canOpenReceipts: receipts.ok, notice: notices && vars ? { templates: notices.templates, vars } : null,
  });
}
