import { parseMoneyToCents } from "@/modules/financing/calculator";

/** Iconos disponibles para un nivel (deben coincidir con la restricción de la base de datos). */
export const LEVEL_ICONS = ["medal", "award", "crown", "gem", "star", "shield", "trophy", "sparkles"] as const;
export type LevelIcon = (typeof LEVEL_ICONS)[number];
export const LEVEL_TERM_CHOICES = [3, 5, 6, 8, 12] as const;

export type LevelRef = { id: string; name: string; color: string; icon: LevelIcon; sortOrder?: number };

export type LevelTerms =
  | { programEnabled: false }
  | {
    programEnabled: true;
    level: LevelRef;
    manual: boolean;
    minDownPaymentPercent: string;
    effectiveMinDownPaymentPercent: string;
    minDownPayment: string | null;
    creditLimit: string;
    usedCredit: string;
    availableCredit: string;
    allowedTerms: number[];
    perks: string[];
  };

const iconSet = new Set<string>(LEVEL_ICONS);
const isText = (value: unknown): value is string => typeof value === "string";

/** Lee la respuesta jsonb de `customer_financing_terms`. Devuelve null si no tiene la forma esperada. */
export function parseLevelTerms(raw: unknown): LevelTerms | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (data.programEnabled !== true) return data.programEnabled === false ? { programEnabled: false } : null;
  const level = data.level as Record<string, unknown> | undefined;
  if (!level || !isText(level.id) || !isText(level.name) || !isText(level.color) || !isText(level.icon) || !iconSet.has(level.icon)) return null;
  if (![data.minDownPaymentPercent, data.effectiveMinDownPaymentPercent, data.creditLimit, data.usedCredit, data.availableCredit].every(isText)) return null;
  if (!Array.isArray(data.allowedTerms) || !data.allowedTerms.every((term) => Number.isInteger(term))) return null;
  return {
    programEnabled: true,
    level: { id: level.id, name: level.name, color: level.color, icon: level.icon as LevelIcon, sortOrder: typeof level.sortOrder === "number" ? level.sortOrder : undefined },
    manual: data.manual === true,
    minDownPaymentPercent: data.minDownPaymentPercent as string,
    effectiveMinDownPaymentPercent: data.effectiveMinDownPaymentPercent as string,
    minDownPayment: isText(data.minDownPayment) ? data.minDownPayment : null,
    creditLimit: data.creditLimit as string,
    usedCredit: data.usedCredit as string,
    availableCredit: data.availableCredit as string,
    allowedTerms: data.allowedTerms as number[],
    perks: Array.isArray(data.perks) ? data.perks.filter(isText) : [],
  };
}

function ceilDiv(numerator: bigint, denominator: bigint) { return (numerator + denominator - 1n) / denominator; }
function bpsToPercent(bps: bigint) { return `${bps / 100n}.${(bps % 100n).toString().padStart(2, "0")}`; }
function percentToBps(value: string) {
  if (!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/.test(value.trim())) throw new Error("El porcentaje debe tener hasta dos decimales.");
  const [whole, fraction = ""] = value.trim().split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

/**
 * Inicial mínima efectiva (en %): el mayor entre el % mínimo del nivel, (precio − crédito disponible) y 0.
 * Reproduce exactamente el cálculo de `customer_financing_terms` en la base de datos; la base de datos
 * vuelve a validarlo al guardar la solicitud.
 */
export function effectiveMinDownPercent(input: { salePrice: string; levelPercent: string; availableCredit: string }) {
  const price = parseMoneyToCents(input.salePrice);
  if (price <= 0n) throw new Error("El precio debe ser mayor que cero.");
  const available = parseMoneyToCents(input.availableCredit);
  const levelAmount = (price * percentToBps(input.levelPercent) + 5000n) / 10000n;
  const needed = price - available;
  let minimum = levelAmount > needed ? levelAmount : needed;
  if (minimum < 0n) minimum = 0n;
  if (minimum > price) minimum = price;
  const bps = ceilDiv(minimum * 10000n, price);
  return { percent: bpsToPercent(bps > 10000n ? 10000n : bps), amountCents: minimum };
}

/** Con 100% de inicial no queda nada que financiar: el cliente no tiene crédito disponible para esta venta. */
export function isCreditBlocked(effectiveMinPercent: string) {
  return percentToBps(effectiveMinPercent) > 9999n;
}

/** Porcentajes ofrecidos: el mínimo del nivel y luego pasos de 5% hasta el 80% (siempre se puede dar más inicial). */
export function levelDownPaymentOptions(effectiveMinPercent: string) {
  const min = percentToBps(effectiveMinPercent);
  const options = [bpsToPercent(min)];
  for (let step = (min / 500n + 1n) * 500n; step <= 8000n; step += 500n) options.push(bpsToPercent(step));
  return options;
}

/** El servidor acepta cualquier inicial con hasta 2 decimales entre el mínimo efectivo y 99.99%. */
export function resolveLevelDownPayment(selectedPercent: string, effectiveMinPercent: string) {
  const selected = percentToBps(selectedPercent || effectiveMinPercent);
  if (selected < percentToBps(effectiveMinPercent) || selected > 9999n) throw new Error("El inicial es menor que el mínimo de tu nivel.");
  return bpsToPercent(selected);
}

export function levelTermOptions(tenantTerms: readonly number[], terms: LevelTerms | null) {
  if (!terms || !terms.programEnabled) return [...tenantTerms];
  return tenantTerms.filter((term) => terms.allowedTerms.includes(term));
}
