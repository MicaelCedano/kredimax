import { describe, expect, it } from "vitest";
import { formatMoneyInput as appMoney } from "../mobile/src/money-input";
import * as app from "../mobile/src/notices";
import { formatMoneyInput } from "../src/modules/financing/input-format";
import { DEFAULT_NOTICE_TEMPLATES, NOTICE_VARIABLES, renderNotice, whatsappUrl, type NoticeVars } from "../src/modules/notices/templates";

describe("reglas copiadas de la web en la app", () => {
  it("escribe los montos igual", () => {
    for (const value of ["", "1", "1234", "1,2345", "0012", "1234567.5", "12.345", ".5", "12a", "1234567890123"]) expect(appMoney(value)).toBe(formatMoneyInput(value));
  });
  it("arma los mismos avisos de WhatsApp, con y sin datos", () => {
    const full = Object.fromEntries(NOTICE_VARIABLES.map(({ key }) => [key, `[${key}]`])) as NoticeVars;
    const partial = { ...full, monto: null, saldo: "" } as NoticeVars;
    for (const vars of [full, partial]) for (const { body } of [...DEFAULT_NOTICE_TEMPLATES, { body: "{monto} {monto} {otra_cosa} {saldo}" }]) expect(app.renderNotice(body, vars)).toEqual(renderNotice(body, vars));
  });
  it("arma el mismo enlace de WhatsApp", () => {
    for (const phone of ["809 555 1234", "1-809-555-1234", "+34 600 111 222", "12345", "+1", "abc", ""]) for (const message of ["Hola, ¿cómo estás?", "  "]) expect(app.whatsappUrl(phone, message)).toBe(whatsappUrl(phone, message));
  });
});
