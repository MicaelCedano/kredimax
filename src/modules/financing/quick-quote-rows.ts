import { calculateFinancingQuote, parseMoneyToCents, type FinancingSettings } from "@/modules/financing/calculator";
import { groupInstallments } from "@/modules/financing/installment-groups";
import { normalizeMoneyInput } from "@/modules/financing/input-format";
import { firstPaymentDate } from "@/modules/financing/schedule-dates";
import { formatDop } from "@/lib/format-money";

export type QuickQuoteInput = { price: string; down: string; downAmount: string; frequency: "monthly" | "fortnightly" };

/** Una fila por plazo permitido. Compartido por el cotizador de la web y el de la app. */
export function quickQuoteRows(settings: FinancingSettings, today: string, { price, down, downAmount, frequency }: QuickQuoteInput) {
  const amount = normalizeMoneyInput(price);
  const customDown = normalizeMoneyInput(downAmount);
  if (customDown) {
    const priceCents = parseMoneyToCents(amount); const downCents = parseMoneyToCents(customDown);
    const cfg = BigInt(Math.round(Number(settings.downPaymentPercent) * 100));
    const minCents = (priceCents * (cfg > 0n && cfg < 3000n ? cfg : 3000n) + 5000n) / 10000n;
    if (downCents < minCents) throw new Error(`El inicial mínimo es ${formatDop((Number(minCents) / 100).toFixed(2))}.`);
  }
  return settings.allowedTerms.map((months) => {
    const quote = calculateFinancingQuote({
      salePrice: amount, deviceCost: amount, downPaymentPercent: down, downPaymentAmount: customDown || undefined,
      annualRatePercent: settings.annualRatePercent, legalExpenses: settings.legalExpenses,
      termMonths: months, frequency, firstInstallmentDate: firstPaymentDate(today, frequency), today,
      recoveryTargetPercent: settings.recoveryTargetPercent, recoveryEnabled: settings.recoveryEnabled,
    });
    return { months, quote, groups: groupInstallments(quote.schedule) };
  });
}
