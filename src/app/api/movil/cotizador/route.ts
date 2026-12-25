import { isoDateInTimeZone } from "@/lib/business-date";
import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { INCOME_CAPACITY_PERCENT } from "@/modules/credit-evaluation/engine";
import { downPaymentOptions, effectiveAnnualRatePercent, parseMoneyToCents, resolveDownPaymentPercent, TERM_ANNUAL_RATE_OVERRIDES } from "@/modules/financing/calculator";
import { normalizeMoneyInput } from "@/modules/financing/input-format";
import { quickQuoteRows } from "@/modules/financing/quick-quote-rows";
import { loadQuoteSettings } from "@/modules/financing/quote-settings.server";

export const runtime = "nodejs";

/** Cotizador rápido: mismas cuentas que /cotizador en la web. No guarda nada. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "financing.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu usuario necesita permiso para consultar financiamientos.");
  const settings = await loadQuoteSettings(access.supabase, access.membership.tenant_id);
  const params = new URL(request.url).searchParams;
  const text = (key: string) => (params.get(key) ?? "").slice(0, 18);
  const frequency = params.get("frecuencia") === "monthly" ? "monthly" as const : "fortnightly" as const;
  const today = isoDateInTimeZone(new Date());
  const base = {
    today, frequency,
    downOptions: downPaymentOptions(settings.downPaymentPercent), defaultDown: resolveDownPaymentPercent("30.00", settings.downPaymentPercent),
    annualRatePercent: settings.annualRatePercent, legalExpenses: settings.legalExpenses, incomePercent: Number(INCOME_CAPACITY_PERCENT),
    termRates: settings.allowedTerms.filter((term) => TERM_ANNUAL_RATE_OVERRIDES[term]).map((term) => ({ months: term, monthlyPercent: Number(effectiveAnnualRatePercent(term, settings.annualRatePercent)) / 12 })),
  };
  let cap: bigint | null = null;
  try {
    const income = normalizeMoneyInput(text("ingreso"));
    if (income) { const monthly = (parseMoneyToCents(income) * INCOME_CAPACITY_PERCENT) / 100n; cap = frequency === "fortnightly" ? monthly / 2n : monthly; }
  } catch { cap = null; }
  if (cap !== null && cap <= 0n) cap = null;
  const installmentCap = cap === null ? null : (Number(cap) / 100).toFixed(2);
  if (!text("precio")) return mobileJson({ ...base, installmentCap, error: null, first: null, rows: [] });
  try {
    const rows = quickQuoteRows(settings, today, { price: text("precio"), down: text("inicial") || base.defaultDown, downAmount: text("monto"), frequency });
    const quote = rows[0]?.quote;
    return mobileJson({
      ...base, installmentCap, error: null,
      first: quote ? { salePrice: quote.salePrice, downPayment: quote.downPayment, downPaymentPercent: quote.downPaymentPercent } : null,
      rows: rows.map((row) => ({
        months: row.months, groups: row.groups, total: row.quote.totalCustomerPays,
        fits: cap === null ? null : row.groups.every((group) => parseMoneyToCents(group.amount) <= cap),
        schedule: row.quote.schedule.map(({ sequence, dueDate, amount }) => ({ sequence, dueDate, amount })),
      })),
    });
  } catch (error) {
    return mobileJson({ ...base, installmentCap, error: error instanceof Error ? error.message : "No se pudo calcular la cotización.", first: null, rows: [] });
  }
}
