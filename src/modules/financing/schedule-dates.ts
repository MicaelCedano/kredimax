import { addIsoCalendarDays } from "@/lib/business-date";

/** Cuota estimada al cotizar (15/30 días después). Las fechas definitivas se fijan al aprobar con quoteDatesFromApproval. */
export function firstPaymentDate(approvalDate: string, frequency: "monthly" | "fortnightly") {
  return addIsoCalendarDays(approvalDate, frequency === "fortnightly" ? 15 : 30);
}

type Half = 15 | 30;

function payDay(year: number, month: number, half: Half) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, half === 15 ? 15 : Math.min(30, lastDay)));
}

/** Próximo 15 o 30 (último día en febrero) estrictamente posterior a la fecha de aprobación. */
export function nextPayDate(approvalDate: string) {
  const base = new Date(`${approvalDate}T00:00:00.000Z`);
  const year = base.getUTCFullYear(), month = base.getUTCMonth();
  for (const [y, m, half] of [[year, month, 15], [year, month, 30], [year, month + 1, 15]] as const) {
    const candidate = payDay(y, m, half);
    if (candidate.getTime() > base.getTime()) return { date: candidate.toISOString().slice(0, 10), half };
  }
  throw new Error("Fecha inválida.");
}

/** Fecha de la cuota n (0 = primera): quincenal alterna 15 y 30; mensual repite el mismo día cada mes. */
function nthPayDate(first: string, firstHalf: Half, frequency: "monthly" | "fortnightly", index: number) {
  const start = new Date(`${first}T00:00:00.000Z`);
  if (frequency === "monthly") return payDay(start.getUTCFullYear(), start.getUTCMonth() + index, firstHalf).toISOString().slice(0, 10);
  const halves = (firstHalf === 15 ? 0 : 1) + index;
  const monthOffset = Math.floor(halves / 2);
  const half: Half = halves % 2 === 0 ? 15 : 30;
  return payDay(start.getUTCFullYear(), start.getUTCMonth() + monthOffset, half).toISOString().slice(0, 10);
}

function toCents(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
}
function fromCents(cents: bigint) {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

type QuoteLike = {
  frequency: "monthly" | "fortnightly";
  firstInstallmentDate: string;
  finalDueDate: string;
  schedule: { sequence: number; dueDate: string; amount?: string; interest?: string; proposedAdjustment?: string }[];
  baseInterest?: string;
  proposedAdjustment?: string;
  totalCustomerPays?: string;
};

/**
 * Fija las fechas al aprobar: todas las cuotas caen el 15 y el 30 (último día en febrero).
 * La primera cuota cobra solo el interés de los días desde la aprobación hasta ese primer 15/30
 * (días ÷ 15 en quincenal, ÷ 30 en mensual), redondeada hacia arriba a RD$50. El capital y los
 * gastos legales de la primera cuota no cambian. Debe coincidir con app_private.quote_dates_from_approval.
 */
export function quoteDatesFromApproval<T extends QuoteLike>(quote: T, approvalDate: string): T {
  const { date: first, half } = nextPayDate(approvalDate);
  const rows = [...quote.schedule].sort((a, b) => a.sequence - b.sequence);
  const schedule = rows.map((row, index) => ({ ...row, dueDate: nthPayDate(first, half, quote.frequency, index) }));
  const next: QuoteLike = { ...quote, firstInstallmentDate: first, finalDueDate: schedule.at(-1)?.dueDate ?? first, schedule };
  const row = schedule[0];
  if (row?.amount && row.interest && row.proposedAdjustment) {
    const days = BigInt((Date.parse(`${first}T00:00:00Z`) - Date.parse(`${approvalDate}T00:00:00Z`)) / 86_400_000);
    const period = quote.frequency === "fortnightly" ? 15n : 30n;
    const interest = toCents(row.interest), amount = toCents(row.amount), adjustment = toCents(row.proposedAdjustment);
    const newInterest = (interest * days * 2n + period) / (period * 2n);
    const raw = amount - interest + newInterest;
    const newAmount = ((raw + 4999n) / 5000n) * 5000n;
    const newAdjustment = adjustment + (newAmount - raw);
    schedule[0] = { ...row, interest: fromCents(newInterest), amount: fromCents(newAmount), proposedAdjustment: fromCents(newAdjustment) };
    if (quote.baseInterest) next.baseInterest = fromCents(toCents(quote.baseInterest) - interest + newInterest);
    if (quote.totalCustomerPays) next.totalCustomerPays = fromCents(toCents(quote.totalCustomerPays) + newAmount - amount);
    if (quote.proposedAdjustment) next.proposedAdjustment = fromCents(toCents(quote.proposedAdjustment) + newAdjustment - adjustment);
  }
  return next as T;
}
