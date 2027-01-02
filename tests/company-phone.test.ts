import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { checkNoticePhone, COMPANY_PHONES, companyPhoneOf, isCompanyPhone, nanpDigits, samePhone } from "../src/lib/validation/company-phone";
import { PAYMENT_WHATSAPP } from "../src/lib/portal/pay";
import { handoverProfileSchema, missingHandoverFields } from "../src/modules/financing/handover-requirements";

describe("teléfonos de KrediMax", () => {
  it("reconoce el número de KrediMax escrito de cualquier forma", () => {
    for (const value of ["8298120404", "829-812-0404", "(829) 812-0404", "+1 829 812 0404", "1-829-812-0404", "+18298120404", " 829.812.0404 "]) {
      expect(isCompanyPhone(value)).toBe(true);
    }
    expect(companyPhoneOf("829-812-0404")?.label).toBe("WhatsApp de avisos de KrediMax");
  });

  it("incluye el WhatsApp de pagos y el teléfono del contrato", () => {
    expect(isCompanyPhone(PAYMENT_WHATSAPP)).toBe(true);
    expect(isCompanyPhone("(829) 266-0404")).toBe(true);
  });

  it("no confunde teléfonos de clientes", () => {
    for (const value of ["829-989-9343", "809-555-0101", "8298120405", "+44 829 812 0404", "", null, undefined, "sin teléfono"]) {
      expect(isCompanyPhone(value)).toBe(false);
    }
  });

  it("solo toma números de 10 dígitos, con o sin el 1 del país", () => {
    expect(nanpDigits("+1 (829) 989-9343")).toBe("8299899343");
    expect(nanpDigits("829-989-9343")).toBe("8299899343");
    expect(nanpDigits("+44 20 7946 0958")).toBeNull();
    expect(nanpDigits("29812040")).toBeNull();
  });

  it("compara teléfonos sin importar el formato", () => {
    expect(samePhone("829-989-9343", "+1 (829) 989 9343")).toBe(true);
    expect(samePhone("829-989-9343", "809-989-9343")).toBe(false);
    expect(samePhone("", "")).toBe(false);
    expect(samePhone(null, "829-989-9343")).toBe(false);
  });

  it("la migración de la base bloquea los mismos números que la app", () => {
    const sql = readFileSync(new URL("../drizzle/0133_block_company_phone.sql", import.meta.url), "utf8");
    const list = sql.match(/IN \(([^)]*)\)/)?.[1] ?? "";
    const inSql = [...list.matchAll(/'(\d{10})'/g)].map((match) => match[1]).sort();
    expect(inSql).toEqual(COMPANY_PHONES.map((phone) => phone.digits).sort());
  });
});

describe("revisión del teléfono al enviar un aviso", () => {
  it("frena el aviso si el teléfono es de KrediMax, aunque coincida con el contrato", () => {
    expect(checkNoticePhone("829-812-0404", "829-989-9343")).toEqual({ kind: "company", label: "WhatsApp de avisos de KrediMax" });
    expect(checkNoticePhone("829-812-0404", "829-812-0404").kind).toBe("company");
    expect(checkNoticePhone("+1 829 812 0404").kind).toBe("company");
  });

  it("alerta si el teléfono no coincide con el del contrato", () => {
    expect(checkNoticePhone("809-555-0101", "829-989-9343")).toEqual({ kind: "contract-mismatch", contractPhone: "829-989-9343" });
  });

  it("no alerta si coincide con el contrato aunque esté escrito distinto", () => {
    expect(checkNoticePhone("+1 829 989 9343", "829-989-9343")).toEqual({ kind: "ok" });
  });

  it("avisa cuando el contrato no tiene un teléfono del cliente para comparar", () => {
    expect(checkNoticePhone("829-989-9343", null).kind).toBe("no-contract-phone");
    expect(checkNoticePhone("829-989-9343", "  ").kind).toBe("no-contract-phone");
    expect(checkNoticePhone("829-989-9343", "829-812-0404").kind).toBe("no-contract-phone");
  });

  it("no compara con el contrato cuando la pantalla no lo tiene", () => {
    expect(checkNoticePhone("809-555-0101")).toEqual({ kind: "ok" });
    expect(checkNoticePhone("", "829-989-9343")).toEqual({ kind: "empty" });
  });
});

describe("datos de entrega", () => {
  const profile = { identity_number: "DEMO-01", phone: "8095550101", address: "Calle de prueba 1", home_location: "Coordenadas o referencia de la vivienda", reference_name: "Contacto de prueba", reference_phone: "+1 809 555 0102" };

  it("cuenta el número de KrediMax como teléfono del cliente faltante", () => {
    expect(handoverProfileSchema.safeParse({ ...profile, phone: "829-812-0404" }).success).toBe(false);
    expect(missingHandoverFields({ ...profile, phone: "+1 829 812 0404" }).map((field) => field.key)).toEqual(["phone"]);
    expect(missingHandoverFields(profile)).toHaveLength(0);
  });
});
