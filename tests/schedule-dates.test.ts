import { describe, expect, it } from "vitest";
import { calculateFinancingQuote } from "../src/modules/financing/calculator";
import { firstPaymentDate, nextPayDate, quoteDatesFromApproval } from "../src/modules/financing/schedule-dates";

describe("approval-based payment dates", () => {
  it.each([
    ["2026-10-24", "fortnightly", "2026-11-08"],
    ["2026-10-24", "monthly", "2026-11-23"],
    ["2026-12-24", "fortnightly", "2027-01-08"],
    ["2028-02-01", "monthly", "2028-03-02"],
  ] as const)("starts %s %s payments on %s", (approval, frequency, expected) => {
    expect(firstPaymentDate(approval, frequency)).toBe(expected);
  });

  it.each([
    ["2026-12-20", "2026-12-30"], ["2026-12-30", "2027-01-15"], ["2027-01-31", "2027-02-15"],
    ["2027-02-15", "2027-02-28"], ["2027-02-28", "2027-03-15"], ["2028-02-10", "2028-02-15"],
  ] as const)("next 15/30 after %s is %s", (approval, expected) => {
    expect(nextPayDate(approval).date).toBe(expected);
  });

  it("puts every fortnightly installment on the 15th or 30th (last day in February)", () => {
    const quote = calculateFinancingQuote({ salePrice: "35000.13", deviceCost: "35000.13", downPaymentPercent: "35.00", annualRatePercent: "48.00", legalExpenses: "1000.00", termMonths: 6, frequency: "fortnightly", firstInstallmentDate: "2026-12-30", today: "2026-12-01", recoveryEnabled: false });
    expect(quoteDatesFromApproval(quote, "2026-12-20").schedule.map((r) => r.dueDate)).toEqual([
      "2026-12-30", "2027-01-15", "2027-01-30", "2027-02-15", "2027-02-28", "2027-03-15", "2027-03-30", "2027-04-15", "2027-04-30", "2027-05-15", "2027-05-30", "2027-06-15"]);
  });

  it("charges only the elapsed days of interest in the first installment", () => {
    const quote = calculateFinancingQuote({ salePrice: "35000.13", deviceCost: "35000.13", downPaymentPercent: "35.00", annualRatePercent: "48.00", legalExpenses: "1000.00", termMonths: 6, frequency: "fortnightly", firstInstallmentDate: "2026-12-30", today: "2026-12-01", recoveryEnabled: false });
    const full = quoteDatesFromApproval(quote, "2026-12-15"); // 15 días: sin cambio
    expect(full.schedule[0].amount).toBe(quote.schedule[0].amount);
    const approved = quoteDatesFromApproval(quote, "2026-12-20"); // 10 días de 15
    const row = approved.schedule[0], original = quote.schedule[0];
    expect(Number(row.interest)).toBeCloseTo(Number(original.interest) * 10 / 15, 2);
    expect(row.principal).toBe(original.principal);
    expect(Number(row.amount) % 50).toBe(0);
    expect(Number(row.amount)).toBeLessThan(Number(original.amount));
    expect(approved.schedule.slice(1)).toEqual(quote.schedule.slice(1).map((r, i) => ({ ...r, dueDate: approved.schedule[i + 1].dueDate })));
    const sum = approved.schedule.reduce((t, r) => t + Number(r.amount), 0);
    expect(Number(approved.totalCustomerPays)).toBeCloseTo(Number(quote.downPayment) + sum, 2);
  });

  it("monthly installments repeat the first 15th/30th each month", () => {
    const quote = calculateFinancingQuote({ salePrice: "35000.13", deviceCost: "35000.13", downPaymentPercent: "35.00", annualRatePercent: "48.00", legalExpenses: "1000.00", termMonths: 3, frequency: "monthly", firstInstallmentDate: "2026-12-30", today: "2026-12-01", recoveryEnabled: false });
    expect(quoteDatesFromApproval(quote, "2027-01-20").schedule.map((r) => r.dueDate)).toEqual(["2027-01-30", "2027-02-28", "2027-03-30"]);
    expect(quoteDatesFromApproval(quote, "2027-01-05").schedule.map((r) => r.dueDate)).toEqual(["2027-01-15", "2027-02-15", "2027-03-15"]);
  });
});
