import { addIsoCalendarDays } from "@/lib/business-date";

/** Debe coincidir con app_private.payment_backdate_max_days() (migración 0134). */
export const PAYMENT_BACKDATE_MAX_DAYS = 7;

/**
 * «Fecha en que pagó» del formulario. Vacía u hoy = pagó hoy (null). La base repite todas las reglas
 * y agrega las que dependen del préstamo; aquí solo se evita el viaje con una fecha imposible.
 */
export function parsePaidOn(value: string, today: string): { ok: true; paidOn: string | null } | { ok: false; state: string } {
  if (!value || value === today) return { ok: true, paidOn: null };
  let oldest: string;
  try { addIsoCalendarDays(value, 0); oldest = addIsoCalendarDays(today, -PAYMENT_BACKDATE_MAX_DAYS); }
  catch { return { ok: false, state: "paid-on-invalid" }; }
  if (value > today) return { ok: false, state: "paid-on-future" };
  if (value < oldest) return { ok: false, state: "paid-on-old" };
  return { ok: true, paidOn: value };
}

const databaseErrors: [string, string][] = [
  ["PAID_ON_FORBIDDEN", "paid-on-forbidden"], ["PAID_ON_FUTURE", "paid-on-future"], ["PAID_ON_TOO_OLD", "paid-on-old"],
  ["PAID_ON_BEFORE_LOAN", "paid-on-before-loan"], ["PAID_ON_BEFORE_LAST_PAYMENT", "paid-on-before-payment"],
];

export const paidOnErrorState = (message: string) => databaseErrors.find(([code]) => message.includes(code))?.[1] ?? null;

export const paidOnMessages: Record<string, string> = {
  "paid-on-invalid": "Revisa la fecha en que pagó.",
  "paid-on-future": "La fecha en que pagó no puede ser posterior a hoy.",
  "paid-on-old": `La fecha en que pagó puede ser de hasta ${PAYMENT_BACKDATE_MAX_DAYS} días atrás.`,
  "paid-on-forbidden": "Solo un administrador puede registrar un pago con una fecha anterior.",
  "paid-on-before-loan": "La fecha en que pagó es anterior al inicio del financiamiento.",
  "paid-on-before-payment": "Ya hay un pago posterior a esa fecha en este financiamiento. Usa la fecha de ese pago o una más reciente.",
  "paid-on-capital": "El abono a capital se registra el mismo día. Quita el abono o deja vacía la fecha en que pagó.",
  "paid-on-balance": "El monto supera lo que debía el cliente en esa fecha, sin la mora de los días siguientes. Revisa el monto o la fecha.",
};

const paidOnFormat = new Intl.DateTimeFormat("es-DO", { dateStyle: "long", timeZone: "UTC" });
export const formatPaidOn = (paidOn: string) => paidOnFormat.format(new Date(`${paidOn}T00:00:00Z`));

/** Momento que se le muestra al cliente como día de su pago, para las pantallas y apps que solo leen una fecha con hora. */
export const customerPaymentMoment = (receivedAt: string, paidOn: string | null) => paidOn ? `${paidOn}T12:00:00-04:00` : receivedAt;
