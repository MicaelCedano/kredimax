import { describe, expect, it } from "vitest";
import { calculateCapitalReduction, isCapitalPaymentDay } from "@/modules/payments/capital-reduction";

const installments = (count: number, amount = "6450.00") => Array.from({ length: count }, (_, index) => ({ id: `i${index}`, amountDue: amount }));

describe("isCapitalPaymentDay", () => {
  it("acepta el 15 y el 30", () => {
    expect(isCapitalPaymentDay("2026-12-15")).toBe(true);
    expect(isCapitalPaymentDay("2026-12-30")).toBe(true);
  });
  it("rechaza otros días", () => {
    expect(isCapitalPaymentDay("2026-12-16")).toBe(false);
    expect(isCapitalPaymentDay("2026-12-31")).toBe(false);
    expect(isCapitalPaymentDay("2026-12-01")).toBe(false);
  });
  it("en febrero el último día cuenta como 30", () => {
    expect(isCapitalPaymentDay("2027-02-28")).toBe(true);
    expect(isCapitalPaymentDay("2028-02-29")).toBe(true);
    expect(isCapitalPaymentDay("2028-02-28")).toBe(false);
  });
});

describe("calculateCapitalReduction", () => {
  it("abono de RD$10,000 con 8 cuotas quincenales de RD$6,450 al 72% anual", () => {
    const result = calculateCapitalReduction({ installments: installments(8), capital: "10000", annualRatePercent: "72.000", periodsPerMonth: 2 });
    expect(result.savedInterest).toBe("2400.00");
    expect(result.remainingBefore).toBe("51600.00");
    // 51,600 - 10,000 - 2,400 = 39,200 / 8 = 4,900
    expect(result.adjusted.every((row) => row.after === "4900.00" && row.before === "6450.00")).toBe(true);
    expect(result.remainingAfter).toBe("39200.00");
  });
  it("mantiene la forma de cuotas desiguales y redondea hacia arriba a RD$50", () => {
    const rows = [{ id: "a", amountDue: "7000.00" }, { id: "b", amountDue: "6000.00" }, { id: "c", amountDue: "6000.00" }];
    const result = calculateCapitalReduction({ installments: rows, capital: "3000", annualRatePercent: "72", periodsPerMonth: 2 });
    for (const row of result.adjusted) expect(Number(row.after) % 50).toBe(0);
    expect(Number(result.adjusted[0].after)).toBeGreaterThan(Number(result.adjusted[1].after));
    expect(Number(result.remainingAfter)).toBeLessThan(19000 - 3000);
    // El ahorro informado es el real, ya con el redondeo a RD$50.
    expect(Number(result.savedInterest)).toBe(19000 - 3000 - Number(result.remainingAfter));
  });
  it("rechaza abonos demasiado grandes o demasiado pequeños", () => {
    expect(() => calculateCapitalReduction({ installments: installments(2), capital: "20000", annualRatePercent: "72", periodsPerMonth: 2 })).toThrow();
    expect(() => calculateCapitalReduction({ installments: installments(8), capital: "1", annualRatePercent: "72", periodsPerMonth: 2 })).toThrow();
  });
  it("cuotas mensuales usan un mes por cuota", () => {
    const result = calculateCapitalReduction({ installments: installments(4, "10000.00"), capital: "5000", annualRatePercent: "72", periodsPerMonth: 1 });
    expect(result.savedInterest).toBe("1200.00");
  });
});
