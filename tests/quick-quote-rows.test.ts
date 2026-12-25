import { describe, expect, it } from "vitest";
import { quickQuoteRows } from "../src/modules/financing/quick-quote-rows";

const settings = { downPaymentPercent: "30.00", annualRatePercent: "72.000", legalExpenses: "1000.00", allowedTerms: [6, 12], recoveryTargetPercent: "100.00", recoveryEnabled: false };
const quote = (input: Partial<Parameters<typeof quickQuoteRows>[2]> = {}) => quickQuoteRows(settings, "2026-12-25", { price: "40,000.00", down: "30.00", downAmount: "", frequency: "fortnightly", ...input });

describe("cotizador rápido", () => {
  it("devuelve una fila por plazo con su cronograma completo", () => {
    const rows = quote();
    expect(rows.map((row) => [row.months, row.quote.schedule.length])).toEqual([[6, 12], [12, 24]]);
    expect(rows[0].quote.downPayment).toBe("12000.00");
  });
  it("usa el inicial en pesos cuando viene y rechaza uno menor que el mínimo", () => {
    expect(quote({ downAmount: "15,000" })[0].quote.downPayment).toBe("15000.00");
    expect(() => quote({ downAmount: "5,000" })).toThrow("El inicial mínimo es RD$12,000.00.");
  });
});
