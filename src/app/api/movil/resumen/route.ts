import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { applicationColumns, returningCustomers, toApplicationItem, type ApplicationRow } from "@/lib/mobile/applications";
import { isoDateInTimeZone } from "@/lib/business-date";
import type { LevelStats } from "@/modules/levels/data.server";

export const runtime = "nodejs";

type Summary = Record<string, unknown> & {
  upcoming?: { customer: string; device: string; dueDate: string; amount: string | number }[];
  recent?: { title: string; detail: string; date: string; amount: string | number | null }[];
};
type Extras = {
  invested?: string; downPayments?: string; installmentPayments?: string;
  earnings?: { d: string; profit: string }[];
  hours?: { h: number; profit: string }[];
  overdueCustomers?: number; overdueOne?: number; overdueTwo?: number; overdueThreePlus?: number;
};
const DAYS = 7;

function addDays(iso: string, delta: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Inicio de la app: las mismas funciones SQL que el inicio web (tenant_dashboard_summary y tenant_dashboard_extras). */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "reports.read");
  if (!access.ok) return mobileAccessError(access.reason);
  const tenantId = access.membership.tenant_id;
  const today = isoDateInTimeZone(new Date());
  const [summaryResult, extrasResult, tenantResult, branchResult, levelResult, pendingResult] = await Promise.all([
    access.supabase.rpc("tenant_dashboard_summary", { p_tenant_id: tenantId, p_from_date: addDays(today, -30), p_to_date: today }),
    access.supabase.rpc("tenant_dashboard_extras", { p_tenant_id: tenantId }),
    access.supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    access.membership.role !== "tenant_admin" && access.membership.branch_id
      ? access.supabase.from("branches").select("name").eq("id", access.membership.branch_id).maybeSingle()
      : Promise.resolve({ data: null }),
    access.supabase.rpc("tenant_level_stats", { p_tenant_id: tenantId }),
    access.supabase.from("credit_applications").select(applicationColumns, { count: "exact" })
      .eq("tenant_id", tenantId).in("status", ["pending", "documents_requested"]).order("created_at", { ascending: false }).limit(3),
  ]);
  if (summaryResult.error || !summaryResult.data || typeof summaryResult.data !== "object" || extrasResult.error || !extrasResult.data || typeof extrasResult.data !== "object") {
    return mobileJson({ error: "No se pudo cargar el resumen." }, 503);
  }
  const pendingRows = (pendingResult.data ?? []) as ApplicationRow[];
  const returning = await returningCustomers(access.supabase, tenantId, pendingRows.map((row) => row.customer_id));
  const summary = summaryResult.data as Summary;
  const extras = extrasResult.data as Extras;
  const num = (value: unknown) => Number(value ?? 0) || 0;
  const byDay = new Map((extras.earnings ?? []).map((row) => [row.d, num(row.profit)]));
  const days = Array.from({ length: DAYS }, (_, index) => {
    const d = addDays(today, index - (DAYS - 1));
    return { d, profit: byDay.get(d) ?? 0 };
  });
  // Misma serie que la gráfica web (EarningsChart): días de toda la historia y horas de hoy.
  const hourNow = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santo_Domingo", hour: "2-digit", hourCycle: "h23" }).format(new Date())) || 0;
  const earnings = {
    today,
    hourNow,
    hours: (extras.hours ?? []).filter((row) => row && typeof row.h === "number").map((row) => ({ h: row.h, profit: num(row.profit) })),
    days: (extras.earnings ?? []).filter((row) => row && typeof row.d === "string").map((row) => ({ d: row.d, profit: num(row.profit) })),
  };
  return mobileJson({
    company: tenantResult.data?.name ?? "Empresa",
    branch: branchResult.data?.name ?? "Todas las sucursales",
    earnings,
    invested: num(extras.invested),
    downPayments: num(extras.downPayments),
    installmentPayments: num(extras.installmentPayments),
    applications: num(summary.applications),
    // Lo que espera una decisión va primero en el inicio de la app. Null si no se pudo consultar.
    pending: pendingResult.error ? null : { count: pendingResult.count ?? 0, items: pendingRows.map((row) => toApplicationItem(row, returning)) },
    levelStats: !levelResult.error && levelResult.data && typeof levelResult.data === "object" ? (levelResult.data as LevelStats) : null,
    todayProfit: days[days.length - 1].profit,
    periodProfit: Math.round(days.reduce((sum, day) => sum + day.profit, 0) * 100) / 100,
    days,
    activeBalance: num(summary.activeBalance),
    received: num(summary.allTimePaymentsReceived),
    overdueBalance: num(summary.overdueBalance),
    collectionRate: num(summary.collectionRate),
    customers: num(summary.customers),
    activeLoans: num(summary.activeLoans),
    overdueInstallments: num(summary.overdueInstallments),
    overdueClients: { total: num(extras.overdueCustomers), one: num(extras.overdueOne), two: num(extras.overdueTwo), threePlus: num(extras.overdueThreePlus) },
    upcoming: (summary.upcoming ?? []).slice(0, 15).map((row) => ({ customer: row.customer, device: row.device, dueDate: row.dueDate, amount: num(row.amount) })),
    recent: (summary.recent ?? []).slice(0, 10).map((row) => ({ title: row.title, detail: row.detail, date: row.date, amount: row.amount === null ? null : num(row.amount) })),
    updatedAt: new Date().toISOString(),
  });
}
