import { parseMoneyToCents } from "@/modules/financing/calculator";

/** Abonos a capital: solo el 15 o el 30 de cada mes (en febrero, el último día del mes cuenta como 30). */
export function isCapitalPaymentDay(isoDate: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (day === 15 || day === 30) return true;
  return month === 2 && day === new Date(Date.UTC(year, 2, 0)).getUTCDate();
}

export type CapitalReductionInput = {
  /** Cuotas futuras sin pagos: son las que se recalculan. */
  installments: { id: string; amountDue: string }[];
  capital: string;
  annualRatePercent: string;
  /** 2 si el cronograma es quincenal, 1 si es mensual. */
  periodsPerMonth: 1 | 2;
};

export type CapitalReduction = {
  savedInterest: string;
  remainingBefore: string;
  remainingAfter: string;
  adjusted: { id: string; before: string; after: string }[];
};

function money(cents: bigint) {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}
function ceilDiv(n: bigint, d: bigint) { return (n + d - 1n) / d; }

/**
 * Regla elegida: el abono baja el capital y se deja de cobrar el interés del tiempo que falta
 * (tasa simple × cuotas restantes). Las cuotas restantes se reparten en proporción y se redondean
 * hacia arriba a múltiplos de RD$50. Debe coincidir con app_private.record_loan_payment_with_capital.
 */
export function calculateCapitalReduction(input: CapitalReductionInput): CapitalReduction {
  const capital = parseMoneyToCents(input.capital);
  const rate = input.annualRatePercent.trim();
  if (!/^\d{1,3}(?:\.\d{1,3})?$/.test(rate)) throw new Error("Revisa la tasa anual.");
  const [whole, fraction = ""] = rate.split(".");
  const rateMilli = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"));
  const n = BigInt(input.installments.length);
  if (n === 0n) throw new Error("No quedan cuotas por recalcular.");
  if (capital <= 0n) throw new Error("El abono debe ser mayor que cero.");
  const amounts = input.installments.map((row) => parseMoneyToCents(row.amountDue));
  const oldTotal = amounts.reduce((sum, value) => sum + value, 0n);
  const denominator = 100000n * BigInt(input.periodsPerMonth) * 12n;
  const saved = (capital * rateMilli * n * 2n + denominator) / (denominator * 2n);
  const target = oldTotal - capital - saved;
  if (target <= 0n) throw new Error("El abono es demasiado grande para recalcular las cuotas.");
  const after = amounts.map((value) => ceilDiv(value * target, oldTotal * 5000n) * 5000n);
  if (after.some((value) => value < 5000n)) throw new Error("El abono es demasiado grande para recalcular las cuotas.");
  const newTotal = after.reduce((sum, value) => sum + value, 0n);
  if (newTotal >= oldTotal - capital) throw new Error("El abono es muy pequeño para bajar la cuota.");
  return {
    // Lo que realmente se deja de cobrar, ya con el redondeo a RD$50.
    savedInterest: money(oldTotal - capital - newTotal),
    remainingBefore: money(oldTotal),
    remainingAfter: money(newTotal),
    adjusted: input.installments.map((row, index) => ({ id: row.id, before: money(amounts[index]), after: money(after[index]) })),
  };
}
