import { describe, expect, it } from "vitest";
import { lateFeeClause } from "@/modules/financing/late-fee-clause";

describe("lateFeeClause", () => {
  it("describe la mora diaria vigente", () => {
    const text = lateFeeClause({ late_fee_enabled: true, late_fee_percent: "0.25", late_fee_grace_days: 3, late_fee_model: "daily_per_financed" });
    expect(text).toContain("0.25% del capital financiado");
    expect(text).toContain("RD$25 por cada RD$10,000");
    expect(text).toContain("3 días calendario");
    expect(text).toContain("una sola por préstamo");
  });
  it("describe el cargo único", () => {
    const text = lateFeeClause({ late_fee_enabled: true, late_fee_percent: "5.00", late_fee_grace_days: 0, late_fee_model: "single_per_installment" });
    expect(text).toContain("único cargo equivalente al 5%");
    expect(text).toContain("Desde el vencimiento");
  });
  it("sin mora activa no hay cargo", () => {
    expect(lateFeeClause(null)).toContain("no cobrará cargo por mora");
    expect(lateFeeClause({ late_fee_enabled: false, late_fee_percent: "0.25", late_fee_grace_days: 3, late_fee_model: "daily_per_financed" })).toContain("no cobrará cargo por mora");
  });
});
