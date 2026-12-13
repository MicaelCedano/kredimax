import { describe, expect, it } from "vitest";
import { calculateFinancingQuote } from "../src/modules/financing/calculator";
import { effectiveMinDownPercent, isCreditBlocked, levelDownPaymentOptions, levelTermOptions, parseLevelTerms, resolveLevelDownPayment } from "../src/modules/levels/terms";

const enabled = {
  programEnabled: true,
  level: { id: "5de5e1ef-1fdf-4ca6-899a-b101489c856f", name: "Bronce", color: "#CD7F32", icon: "medal", sortOrder: 1 },
  manual: false, minDownPaymentPercent: "30.00", effectiveMinDownPaymentPercent: "30.00", minDownPayment: "300.00",
  creditLimit: "40000.00", usedCredit: "12705.00", availableCredit: "27295.00", allowedTerms: [3, 5, 6], perks: ["Atención prioritaria"],
};

describe("inicial mínimo efectivo por nivel", () => {
  it("usa el porcentaje del nivel cuando hay crédito de sobra", () => {
    expect(effectiveMinDownPercent({ salePrice: "20000.00", levelPercent: "30.00", availableCredit: "27295.00" })).toEqual({ percent: "30.00", amountCents: 600000n });
  });
  it("sube el inicial cuando el precio supera el crédito disponible", () => {
    // precio 50,000 − disponible 27,295 = 22,705 → 45.41%
    expect(effectiveMinDownPercent({ salePrice: "50000.00", levelPercent: "30.00", availableCredit: "27295.00" }).percent).toBe("45.41");
  });
  it("redondea hacia arriba para que el inicial real nunca quede por debajo del mínimo", () => {
    const { percent, amountCents } = effectiveMinDownPercent({ salePrice: "3333.33", levelPercent: "0.00", availableCredit: "1000.00" });
    const down = (3333_33n * BigInt(percent.replace(".", "")) + 5000n) / 10000n;
    expect(down >= amountCents).toBe(true);
  });
  it("Diamante con 0% no exige inicial mientras alcance el crédito", () => {
    expect(effectiveMinDownPercent({ salePrice: "25000.00", levelPercent: "0.00", availableCredit: "300000.00" }).percent).toBe("0.00");
  });
  it("Diamante no es crédito ilimitado: sobre el límite exige el excedente", () => {
    expect(effectiveMinDownPercent({ salePrice: "400000.00", levelPercent: "0.00", availableCredit: "300000.00" }).percent).toBe("25.00");
  });
  it("sin crédito disponible exige el 100% y se bloquea", () => {
    const { percent } = effectiveMinDownPercent({ salePrice: "10000.00", levelPercent: "30.00", availableCredit: "0.00" });
    expect(percent).toBe("100.00");
    expect(isCreditBlocked(percent)).toBe(true);
    expect(isCreditBlocked("99.99")).toBe(false);
  });
  it("rechaza precios inválidos", () => {
    expect(() => effectiveMinDownPercent({ salePrice: "0.00", levelPercent: "30.00", availableCredit: "1.00" })).toThrow();
    expect(() => effectiveMinDownPercent({ salePrice: "abc", levelPercent: "30.00", availableCredit: "1.00" })).toThrow();
  });
});

describe("opciones y validación del inicial", () => {
  it("ofrece el mínimo y luego pasos de 5% hasta 80%", () => {
    expect(levelDownPaymentOptions("30.00")).toEqual(["30.00", "35.00", "40.00", "45.00", "50.00", "55.00", "60.00", "65.00", "70.00", "75.00", "80.00"]);
    expect(levelDownPaymentOptions("0.00").slice(0, 3)).toEqual(["0.00", "5.00", "10.00"]);
    expect(levelDownPaymentOptions("45.41").slice(0, 3)).toEqual(["45.41", "50.00", "55.00"]);
    expect(levelDownPaymentOptions("92.00")).toEqual(["92.00"]);
  });
  it("acepta un inicial mayor al mínimo pero nunca uno menor", () => {
    expect(resolveLevelDownPayment("40", "30.00")).toBe("40.00");
    expect(resolveLevelDownPayment("", "25.00")).toBe("25.00");
    expect(() => resolveLevelDownPayment("29.99", "30.00")).toThrow();
    expect(() => resolveLevelDownPayment("100", "30.00")).toThrow();
    expect(() => resolveLevelDownPayment("30.001", "30.00")).toThrow();
  });
});

describe("plazos y lectura de condiciones", () => {
  it("el nivel solo restringe los plazos que la empresa ya habilita", () => {
    expect(levelTermOptions([3, 5, 6], parseLevelTerms(enabled))).toEqual([3, 5, 6]);
    expect(levelTermOptions([3, 5, 6, 8, 12], parseLevelTerms({ ...enabled, allowedTerms: [3, 6] }))).toEqual([3, 6]);
    expect(levelTermOptions([3, 5, 6], parseLevelTerms({ programEnabled: false }))).toEqual([3, 5, 6]);
    expect(levelTermOptions([3, 5, 6], null)).toEqual([3, 5, 6]);
  });
  it("descarta respuestas con forma inesperada", () => {
    expect(parseLevelTerms(null)).toBeNull();
    expect(parseLevelTerms({})).toBeNull();
    expect(parseLevelTerms({ ...enabled, level: { ...enabled.level, icon: "bomb" } })).toBeNull();
    expect(parseLevelTerms({ ...enabled, allowedTerms: ["3"] })).toBeNull();
    expect(parseLevelTerms(enabled)).toMatchObject({ programEnabled: true, perks: ["Atención prioritaria"] });
  });
});

describe("cotización con inicial en cero", () => {
  const base = { salePrice: "10000.00", deviceCost: "10000.00", annualRatePercent: "48.000", legalExpenses: "1000.00", termMonths: 6, frequency: "monthly" as const, firstInstallmentDate: "2030-01-31", today: "2030-01-01" };
  it("financia todo el precio cuando el inicial es 0%", () => {
    const quote = calculateFinancingQuote({ ...base, downPaymentPercent: "0.00" });
    expect(quote.downPayment).toBe("0.00");
    expect(quote.principal).toBe("10000.00");
  });
  it("sigue rechazando 100% de inicial y porcentajes negativos", () => {
    expect(() => calculateFinancingQuote({ ...base, downPaymentPercent: "100.00" })).toThrow();
    expect(() => calculateFinancingQuote({ ...base, downPaymentPercent: "-5" })).toThrow();
  });
});

import { readFileSync } from "node:fs";

describe("migración 0107 (guardas de seguridad)", () => {
  const sql = readFileSync(new URL("../drizzle/0107_customer_levels.sql", import.meta.url), "utf8");
  it("activa RLS y no da escritura directa a las tablas del programa", () => {
    for (const table of ["customer_levels", "level_program_settings", "customer_level_history"]) expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
    expect(sql).toContain("GRANT SELECT ON public.customer_levels, public.level_program_settings, public.customer_level_history TO authenticated");
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE)[^;]*customer_levels/);
  });
  it("solo settings.manage administra el programa y el nivel del cliente está protegido", () => {
    expect(sql).toContain("has_tenant_permission(p_tenant_id,'settings.manage')");
    expect(sql).toContain("LEVEL_WRITE_FORBIDDEN");
    expect(sql).toContain("LEVEL_HAS_HISTORY");
    expect(sql).toContain("CREDIT_LIMIT_EXCEEDED");
    expect(sql).toContain("levelConditions");
  });
  it("no deja IF…THEN con CASE (rompe el parche de create_credit_application)", () => {
    expect(sql).not.toContain("v_new := 'CASE WHEN");
  });
});
