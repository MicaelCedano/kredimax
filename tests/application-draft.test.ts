import { describe, expect, it } from "vitest";
import { DRAFT_MAX_AGE_MS, DRAFT_VERSION, draftHasContent, draftStorageKey, draftSummary, parseDraft, type ApplicationDraft } from "@/modules/financing/application-draft";

const base: ApplicationDraft = {
  v: DRAFT_VERSION, savedAt: 1_000_000, step: 1, customerMode: "new", customerId: "", customer: null, branchId: "", incomeSource: "", customerIdentityNumber: "",
  customerQuery: "", employer: "", monthlyIncome: "", referenceRelationship: "", category: "", modelChoice: "", storageGb: "", brand: "", model: "", imei: "", salePrice: "",
  downPaymentPercent: "30", termMonths: 12, frequency: "monthly", fields: {},
};

describe("borrador de solicitud", () => {
  it("usa una sola clave por empresa y usuario", () => {
    expect(draftStorageKey("t1:u1")).toBe(draftStorageKey("t1:u1"));
    expect(draftStorageKey("t1:u1")).not.toBe(draftStorageKey("t1:u2"));
  });
  it("un formulario vacío no cuenta como borrador", () => {
    expect(draftHasContent(base)).toBe(false);
    expect(draftHasContent({ ...base, fields: { customerFullName: "  " } })).toBe(false);
    expect(draftHasContent({ ...base, model: "A15" })).toBe(true);
    expect(draftHasContent({ ...base, fields: { customerFullName: "ANA" } })).toBe(true);
  });
  it("recupera un borrador válido y descarta datos inválidos o vencidos", () => {
    const raw = JSON.stringify({ ...base, fields: { customerFullName: "ANA", evil: "x" } });
    const parsed = parseDraft(raw, 1_000_000 + 1000);
    expect(parsed?.fields).toEqual({ customerFullName: "ANA" });
    expect(parseDraft(raw, 1_000_000 + DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(parseDraft("no es json")).toBeNull();
    expect(parseDraft(JSON.stringify({ ...base, v: 99 }), 1_000_001)).toBeNull();
    expect(parseDraft(null)).toBeNull();
  });
  it("no usa modo existente sin cliente guardado", () => {
    expect(parseDraft(JSON.stringify({ ...base, customerMode: "existing" }), 1_000_001)?.customerMode).toBe("new");
  });
  it("resume cliente y equipo", () => {
    expect(draftSummary({ ...base, brand: "Samsung", model: "A15", fields: { customerFullName: "ANA" } })).toEqual({ customer: "ANA", device: "Samsung A15" });
    expect(draftSummary(base)).toEqual({ customer: "Cliente sin nombre", device: "Equipo sin definir" });
  });
});
