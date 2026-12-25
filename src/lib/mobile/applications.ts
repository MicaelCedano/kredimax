import type { SupabaseClient } from "@supabase/supabase-js";

export const applicationColumns = "id,customer_id,status,created_at,created_by_name,quote_snapshot,requested_amount";

type Quote = {
  applicant?: { customerName?: string };
  device?: { brand?: string; model?: string };
  salePrice?: string; fixedInstallment?: string; frequency?: string; installmentCount?: number; termMonths?: number;
  schedule?: { amount: string }[]; adjustmentRequiresApproval?: boolean;
};
export type ApplicationRow = { id: string; customer_id: string; status: string; created_at: string; created_by_name: string | null; quote_snapshot: unknown; requested_amount: string | null };

export function toApplicationItem(row: ApplicationRow, returning?: Set<string>) {
  const quote = (row.quote_snapshot ?? {}) as Quote;
  const schedule = quote.schedule ?? [];
  return {
    id: row.id,
    status: row.status,
    createdAt: row.created_at,
    sellerName: row.created_by_name,
    customerName: quote.applicant?.customerName ?? "Cliente",
    device: [quote.device?.brand, quote.device?.model].filter(Boolean).join(" ") || "Equipo",
    salePrice: quote.salePrice ?? row.requested_amount,
    installment: quote.fixedInstallment ?? null,
    frequency: quote.frequency ?? null,
    installmentCount: quote.installmentCount ?? null,
    variableInstallments: schedule.some((entry) => entry.amount !== schedule[0].amount),
    adjustmentRequiresApproval: Boolean(quote.adjustmentRequiresApproval),
    ...(returning ? { newCustomer: !returning.has(row.customer_id) } : {}),
  };
}

/** Clientes que ya tuvieron un financiamiento; los demás son clientes nuevos. Undefined si no se pudo consultar. */
export async function returningCustomers(supabase: SupabaseClient, tenantId: string, customerIds: string[]): Promise<Set<string> | undefined> {
  const ids = [...new Set(customerIds)];
  if (!ids.length) return new Set();
  const { data, error } = await supabase.from("loans").select("customer_id").eq("tenant_id", tenantId).in("customer_id", ids);
  return error ? undefined : new Set((data ?? []).map((loan) => loan.customer_id as string));
}
