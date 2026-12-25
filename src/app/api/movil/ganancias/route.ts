import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { isoDateInTimeZone } from "@/lib/business-date";

export const runtime = "nodejs";

type Extras = { invested?: string; earnings?: { d: string; profit: string }[] };
const DAYS = 7;

function addDays(iso: string, delta: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Datos del widget: misma función SQL que la gráfica del inicio web (tenant_dashboard_extras). */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "reports.read");
  if (!access.ok) return mobileAccessError(access.reason);
  const { data, error } = await access.supabase.rpc("tenant_dashboard_extras", { p_tenant_id: access.membership.tenant_id });
  if (error || !data || typeof data !== "object") return mobileJson({ error: "No se pudieron cargar las ganancias." }, 503);
  const extras = data as Extras;
  const today = isoDateInTimeZone(new Date());
  const byDay = new Map((extras.earnings ?? []).map((row) => [row.d, Number(row.profit) || 0]));
  const days = Array.from({ length: DAYS }, (_, index) => {
    const d = addDays(today, index - (DAYS - 1));
    return { d, profit: byDay.get(d) ?? 0 };
  });
  return mobileJson({
    invested: Number(extras.invested ?? 0) || 0,
    accrued: Math.round((extras.earnings ?? []).reduce((sum, row) => sum + (Number(row.profit) || 0), 0) * 100) / 100,
    todayProfit: days[days.length - 1].profit,
    periodProfit: Math.round(days.reduce((sum, day) => sum + day.profit, 0) * 100) / 100,
    periodDays: DAYS,
    days,
    updatedAt: new Date().toISOString(),
  });
}
