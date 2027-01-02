import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isoDateInTimeZone } from "@/lib/business-date";
import { customerPaymentMoment } from "@/modules/payments/paid-on";

export type PortalInstallment = { sequence: number; dueDate: string; due: number; paid: number; remaining: number; state: "paid" | "overdue" | "pending" | "partial" };
export type PortalLoan = {
  id: string; status: string; device: string; contractNumber: string | null; installments: PortalInstallment[];
  total: number; paid: number; remaining: number; paidCount: number; installmentCount: number;
};
export type PortalPayment = { id: string; amount: number; receivedAt: string; method: string; receipt: string | null };
export type PortalData = {
  loans: PortalLoan[]; payments: PortalPayment[];
  remaining: number; lateFees: number; overdueAmount: number; overdueCount: number;
  next: { dueDate: string; amount: number } | null;
};

const num = (value: string | number | null | undefined) => Number(value ?? 0);
const money = (value: number) => Math.round(value * 100) / 100;

/** Todo lo que el cliente ve en la app. Se filtra siempre por su customer_id. */
export async function loadPortalData(customerId: string, tenantId: string): Promise<PortalData> {
  const admin = createSupabaseAdminClient();
  const today = isoDateInTimeZone(new Date());
  const { data: loanRows, error: loanError } = await admin.from("loans")
    .select("id,status,contract_id,device_id,installment_count").eq("tenant_id", tenantId).eq("customer_id", customerId)
    .in("status", ["active", "paid_off"]).order("created_at", { ascending: false });
  if (loanError) throw new Error("No se pudieron cargar los financiamientos.");
  const loans = loanRows ?? [];
  const empty: PortalData = { loans: [], payments: [], remaining: 0, lateFees: 0, overdueAmount: 0, overdueCount: 0, next: null };
  if (!loans.length) return empty;
  const loanIds = loans.map((loan) => loan.id);

  const [devices, contracts, installments, payments, fees] = await Promise.all([
    admin.from("devices").select("id,brand,model").eq("tenant_id", tenantId).in("id", loans.map((loan) => loan.device_id)),
    admin.from("credit_contracts").select("id,contract_number").eq("tenant_id", tenantId).in("id", loans.map((loan) => loan.contract_id)),
    admin.from("installments").select("loan_id,sequence,due_date,amount_due,amount_paid,status").eq("tenant_id", tenantId).in("loan_id", loanIds).order("sequence").limit(5000),
    admin.from("payments").select("id,loan_id,amount,received_at,paid_on,payment_method,receipt_number").eq("tenant_id", tenantId).in("loan_id", loanIds).is("reversed_at", null).order("received_at", { ascending: false }).limit(200),
    admin.from("late_fees").select("amount,amount_paid,waived_amount,status").eq("tenant_id", tenantId).in("loan_id", loanIds).eq("status", "open"),
  ]);
  // Nunca mostrar saldo cero si falló una consulta financiera.
  if (devices.error || contracts.error || installments.error || payments.error || fees.error) throw new Error("No se pudo cargar tu información.");
  const deviceName = new Map((devices.data ?? []).map((d) => [d.id, `${d.brand} ${d.model}`.trim()]));
  const contractNumber = new Map((contracts.data ?? []).map((c) => [c.id, c.contract_number]));

  let overdueAmount = 0, overdueCount = 0, remainingTotal = 0;
  let next: PortalData["next"] = null;
  const result: PortalLoan[] = loans.map((loan) => {
    const rows = (installments.data ?? []).filter((row) => row.loan_id === loan.id).map((row): PortalInstallment => {
      const due = num(row.amount_due), paid = num(row.amount_paid);
      const waived = row.status === "waived";
      const remaining = waived ? 0 : money(Math.max(0, due - paid));
      const state = remaining <= 0 ? "paid" : row.due_date < today ? "overdue" : paid > 0 ? "partial" : "pending";
      return { sequence: row.sequence, dueDate: row.due_date, due, paid, remaining, state };
    });
    for (const row of rows) {
      if (row.remaining <= 0) continue;
      remainingTotal += row.remaining;
      if (row.state === "overdue") { overdueAmount += row.remaining; overdueCount += 1; }
      else if (!next || row.dueDate < next.dueDate) next = { dueDate: row.dueDate, amount: row.remaining };
    }
    return {
      id: loan.id, status: loan.status, device: deviceName.get(loan.device_id) ?? "Equipo", contractNumber: contractNumber.get(loan.contract_id) ?? null,
      installments: rows, total: money(rows.reduce((s, r) => s + r.due, 0)), paid: money(rows.reduce((s, r) => s + r.paid, 0)),
      remaining: money(rows.reduce((s, r) => s + r.remaining, 0)),
      paidCount: rows.filter((r) => r.state === "paid").length, installmentCount: loan.installment_count,
    };
  });
  // Si no hay cuota futura pero hay atrasadas, la próxima a pagar es la atrasada más vieja.
  if (!next && overdueCount) {
    const oldest = result.flatMap((l) => l.installments).filter((r) => r.state === "overdue").sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    if (oldest) next = { dueDate: oldest.dueDate, amount: oldest.remaining };
  }
  const lateFees = money((fees.data ?? []).reduce((s, f) => s + Math.max(0, num(f.amount) - num(f.amount_paid) - num(f.waived_amount)), 0));
  return {
    loans: result,
    payments: (payments.data ?? []).map((p) => ({ id: p.id, amount: num(p.amount), receivedAt: customerPaymentMoment(p.received_at, p.paid_on), method: p.payment_method, receipt: p.receipt_number })),
    remaining: money(remainingTotal + lateFees), lateFees, overdueAmount: money(overdueAmount), overdueCount, next,
  };
}
