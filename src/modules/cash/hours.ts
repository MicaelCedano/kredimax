import { z } from "zod";
import { BUSINESS_TIME_ZONE } from "@/lib/business-date";

/** Un día de trabajo: 1 = lunes … 7 = domingo. Un día que no está en la lista es libre. */
export type CashDay = { day: number; opens: string; closes: string };
export type CashAccess = {
  limited: boolean; open: boolean; reason?: "day_off" | "before" | "after" | null;
  opens?: string | null; closes?: string | null; until?: string | null; extended?: boolean;
};

export const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;
/** Roles que cobran: son los que llevan horario. El administrador nunca se limita. */
export const CASH_ROLES = ["branch_manager", "sales", "cashier", "collections"];
export const DEFAULT_CASH_HOURS: CashDay[] = [1, 2, 3, 4, 5, 6].map((day) => ({ day, opens: "08:00", closes: "18:00" }));
export const EXTENSION_MINUTES = [30, 60, 120, 180] as const;

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const schema = z.array(z.object({ day: z.number().int().min(1).max(7), opens: time, closes: time }).refine((row) => row.closes > row.opens)).max(7)
  .refine((rows) => new Set(rows.map((row) => row.day)).size === rows.length);

/** null = dato inválido o ausente. Una lista vacía significa «sin límite de horario». */
export function parseCashHours(raw: FormDataEntryValue | null): CashDay[] | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

export function formatHour(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "a. m." : "p. m."}`;
}

const localTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: BUSINESS_TIME_ZONE });
export const formatInstantHour = (iso: string) => formatHour(localTime.format(new Date(iso)));

/** «Lunes a sábado, 8:00 a. m. a 6:00 p. m.»; agrupa días seguidos con las mismas horas. */
export function describeCashHours(hours: CashDay[]) {
  if (!hours.length) return "Sin límite de horario";
  const groups: { from: number; to: number; opens: string; closes: string }[] = [];
  for (const row of [...hours].sort((a, b) => a.day - b.day)) {
    const last = groups.at(-1);
    if (last && last.to === row.day - 1 && last.opens === row.opens && last.closes === row.closes) last.to = row.day;
    else groups.push({ from: row.day, to: row.day, opens: row.opens, closes: row.closes });
  }
  const name = (day: number) => WEEKDAYS[day - 1].toLowerCase();
  const text = groups.map((group) => `${group.from === group.to ? name(group.from) : `${name(group.from)} ${group.to === group.from + 1 ? "y" : "a"} ${name(group.to)}`}, ${formatHour(group.opens)} a ${formatHour(group.closes)}`).join(" · ");
  return text[0].toUpperCase() + text.slice(1);
}

/** Por qué está cerrada la caja, en una frase. */
export function closedReason(access: CashAccess) {
  if (access.reason === "before" && access.opens) return `La caja abre hoy a las ${formatHour(access.opens)}`;
  if (access.reason === "after" && access.closes) return `La caja cerró automáticamente a las ${formatHour(access.closes)}`;
  return "Hoy no es día de trabajo";
}

export const OUTSIDE_HOURS_MESSAGE = "Tu caja está cerrada a esta hora, así que no se registró nada. Un administrador puede darte una prórroga con su llave.";
export const isOutsideHours = (error: { message?: string } | null | undefined) => Boolean(error?.message?.includes("CASH_OUTSIDE_HOURS"));
