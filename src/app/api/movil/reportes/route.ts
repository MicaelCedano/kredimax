import { isoDateInTimeZone } from "@/lib/business-date";
import { decimalToCents } from "@/lib/format-money";
import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { parseReportRange } from "@/lib/reports/report-csv.server";

export const runtime = "nodejs";
type Values = Record<string, number | string> | null;

/** Indicadores y conciliación del período, como /reportes en la web. Por defecto, el mes en curso. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "reports.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu usuario no tiene permiso para consultar los reportes.");
  const params = new URL(request.url).searchParams;
  const today = isoDateInTimeZone(new Date());
  const range = parseReportRange(params.get("from") || `${today.slice(0, 7)}-01`, params.get("to") || today);
  if (!range) return mobileJson({ error: "Revisa las fechas: la final debe ser igual o posterior a la inicial." }, 400);
  const query = { p_tenant_id: access.membership.tenant_id, p_from_date: range.from, p_to_date: range.to };
  const [summary, reconciliation] = await Promise.all([access.supabase.rpc("tenant_report_summary", query), access.supabase.rpc("tenant_payment_reconciliation", query)]);
  const report = summary.data as unknown as Values;
  if (summary.error || !report) return mobileJson({ error: "No se pudieron calcular los reportes. Revisa el rango de fechas o tus permisos." }, 503);
  const check = reconciliation.error ? null : reconciliation.data as unknown as Values;
  const number = (values: NonNullable<Values>, key: string) => Number(values[key] ?? 0);
  const amount = (values: NonNullable<Values>, key: string) => String(values[key] ?? "0");
  return mobileJson({
    ...range, today,
    customers: number(report, "customers"), devices: number(report, "devices"), applications: number(report, "applications"), activeLoans: number(report, "activeLoans"),
    openReceivable: amount(report, "openReceivable"), paymentsReceived: amount(report, "paymentsReceived"), overdueInstallments: number(report, "overdueInstallments"), overdueBalance: amount(report, "overdueBalance"),
    reconciliation: check ? {
      payments: number(check, "paymentCount"), expected: amount(check, "expectedLedgerNet"), actual: amount(check, "actualLedgerNet"), difference: amount(check, "ledgerDifference"),
      receipts: number(check, "receiptMismatchCount"), allocations: number(check, "allocationMismatchCount"), reversals: number(check, "reversalMismatchCount"),
      clean: number(check, "receiptMismatchCount") + number(check, "allocationMismatchCount") + number(check, "reversalMismatchCount") === 0 && decimalToCents(amount(check, "ledgerDifference")) === 0n,
    } : null,
  });
}
