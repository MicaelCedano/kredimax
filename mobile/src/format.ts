/** Igual que la web: RD$4,200.00 (formatDop). */
export function money(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(number)) return "—";
  const [whole, fraction] = Math.abs(number).toFixed(2).split(".");
  return `${number < 0 ? "−" : ""}RD$${count(Number(whole))}.${fraction}`;
}
export function count(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const longMonths = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** Hora de Santo Domingo (UTC−4 todo el año) sin depender de la zona del teléfono; se lee con getUTC*. */
function local(iso: string): Date | null {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : new Date(time - 4 * 3_600_000);
}
function clock(date: Date): string {
  const hours = date.getUTCHours();
  return `${hours % 12 || 12}:${String(date.getUTCMinutes()).padStart(2, "0")} ${hours < 12 ? "a. m." : "p. m."}`;
}
/** Fecha de hoy en Santo Domingo (AAAA-MM-DD). */
export const todayLocal = () => local(new Date().toISOString())!.toISOString().slice(0, 10);
/** 20 oct 2026, 2:24 p. m. */
export function dateTime(iso: string): string {
  const date = local(iso);
  return date ? `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${clock(date)}` : "";
}
/** 20/10/26, 2:24 p. m. */
export function shortDateTime(iso: string): string {
  const date = local(iso);
  return date ? `${date.getUTCDate()}/${date.getUTCMonth() + 1}/${String(date.getUTCFullYear()).slice(2)}, ${clock(date)}` : "";
}
/** Día (hora local) de un instante: 20 oct 2026 */
export function dayOf(iso: string): string {
  const date = local(iso);
  return date ? `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}` : "";
}
/** 20 de octubre de 2026 */
export function longDay(iso: string): string {
  const date = local(iso);
  return date ? `${date.getUTCDate()} de ${longMonths[date.getUTCMonth()]} de ${date.getUTCFullYear()}` : "";
}
/** Fecha sin hora (AAAA-MM-DD): 25 oct 2026 */
export function dateOnly(value: string | null | undefined): string {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "—";
  return `${day} ${months[month - 1]} ${year}`;
}
/** 25/10/2026, como las fechas de promesas y seguimientos en la web. */
export function slashDate(value: string | null | undefined): string {
  return value ? value.slice(0, 10).split("-").reverse().join("/") : "—";
}
export function dayMonth(value: string): string {
  return `${Number(value.slice(8, 10))} ${months[Number(value.slice(5, 7)) - 1]}`;
}
export function frequencyLabel(value: string | null | undefined): string {
  return value === "fortnightly" ? "quincenal" : "mensual";
}
export function initials(name: string): string {
  return name.replace(/^DEMO\s*·\s*/i, "").trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "U";
}

export const statusLabels: Record<string, string> = {
  pending: "Pendiente de evaluación", documents_requested: "Documentación solicitada", approved: "Aprobada", rejected: "Rechazada",
};
export const eventLabels: Record<string, string> = {
  created: "Solicitud creada", application_created: "Solicitud creada", reviewed: "Decisión registrada", review: "Decisión registrada",
  approved: "Solicitud aprobada", rejected: "Solicitud rechazada", documents_requested: "Documentación solicitada",
  loan_activated: "Financiamiento activado", activated: "Financiamiento activado",
};
export const roleLabels: Record<string, string> = {
  tenant_admin: "Administrador", branch_manager: "Encargado de sucursal", sales: "Ventas", cashier: "Caja", collections: "Cobros",
  auditor: "Auditoría", mdm_operator: "Programador MDM", platform_admin: "Administrador de plataforma",
};
export const loanStatusLabels: Record<string, string> = { draft: "Borrador", pending: "Pendiente", approved: "Aprobado", active: "Activo", paid_off: "Pagado", rejected: "Rechazado", cancelled: "Cancelado" };
