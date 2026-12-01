import { describe, expect, it } from "vitest";
import { buildNoticeVars } from "@/modules/notices/build-vars";
import { DEFAULT_NOTICE_TEMPLATES, mergeTemplates, renderNotice, unknownVariables, whatsappNumber, whatsappUrl } from "@/modules/notices/templates";

const base = { name: "Juan Pérez", company: "KrediMax", today: "2026-12-10", contractByLoan: new Map([["l1", "CT-0001"]]), lateFees: [], payments: [] };
const inst = (dueDate: string, amountDue = "1500.00", amountPaid = "0.00", status = "pending") => ({ loanId: "l1", dueDate, amountDue, amountPaid, status });

describe("avisos de WhatsApp", () => {
  it("calcula atraso, monto vencido, saldo y contrato", () => {
    const vars = buildNoticeVars({ ...base, installments: [inst("2026-12-01", "1500.00", "500.00", "partial"), inst("2026-12-20"), inst("2027-01-20")] });
    expect(vars.dias_atraso).toBe("9");
    expect(vars.monto).toBe("RD$1,000.00");
    expect(vars.fecha_vencimiento).toBe("01/12/2026");
    expect(vars.saldo).toBe("RD$4,000.00");
    expect(vars.numero_prestamo).toBe("CT-0001");
  });

  it("con varios contratos, saldo y número hablan del mismo contrato", () => {
    const vars = buildNoticeVars({
      ...base, contractByLoan: new Map([["l1", "CT-0001"], ["l2", "CT-0002"]]),
      installments: [inst("2026-12-20"), { ...inst("2026-12-05"), loanId: "l2" }, { ...inst("2027-01-05"), loanId: "l2" }],
    });
    expect(vars.numero_prestamo).toBe("CT-0002");
    expect(vars.saldo).toBe("RD$3,000.00");
  });

  it("sin atraso usa la próxima cuota y 0 días", () => {
    const vars = buildNoticeVars({ ...base, installments: [inst("2026-12-20")] });
    expect(vars.dias_atraso).toBe("0");
    expect(vars.monto).toBe("RD$1,500.00");
  });

  it("suma la mora abierta y toma el último pago no revertido", () => {
    const vars = buildNoticeVars({
      ...base, installments: [],
      lateFees: [{ loanId: "l1", amount: "100.00", amountPaid: "20.00", waivedAmount: "10.00", status: "open" }],
      payments: [
        { loanId: "l1", amount: "900.00", receiptNumber: "REC-1", receivedAt: "2026-11-01T10:00:00Z", reversedAt: null },
        { loanId: "l1", amount: "950.00", receiptNumber: "REC-2", receivedAt: "2026-12-01T10:00:00Z", reversedAt: "2026-12-02T10:00:00Z" },
      ],
    });
    expect(vars.mora).toBe("RD$70.00");
    expect(vars.recibo).toBe("REC-1");
    expect(vars.monto_pago).toBe("RD$900.00");
  });

  it("rellena variables y marca como faltantes las que no tienen dato", () => {
    const vars = buildNoticeVars({ ...base, installments: [] });
    const { text, missing } = renderNotice("Hola {nombre}, tu cuota {monto} de {empresa} {raro}", vars);
    expect(text).toBe("Hola Juan Pérez, tu cuota — de KrediMax {raro}");
    expect(missing).toEqual(["monto"]);
    expect(unknownVariables("{nombre} {raro}")).toEqual(["raro"]);
  });

  it("las plantillas por defecto solo usan variables válidas y se pueden sobrescribir", () => {
    for (const item of DEFAULT_NOTICE_TEMPLATES) expect(unknownVariables(item.body)).toEqual([]);
    expect(DEFAULT_NOTICE_TEMPLATES.map((item) => item.key)).toEqual(["recordatorio", "cuota_vencida", "aviso_mora", "pago_recibido", "saldo_pendiente"]);
    const merged = mergeTemplates([{ key: "saldo_pendiente", name: "x", body: "Hola" }, { key: "otra", name: "y", body: "z" }]);
    expect(merged).toHaveLength(5);
    expect(merged[4].body).toBe("Hola");
    expect(merged[4].name).toBe("Saldo pendiente");
  });

  it("arma el enlace wa.me con formato internacional de RD", () => {
    expect(whatsappNumber("809 555 1234")).toBe("18095551234");
    expect(whatsappNumber("+34 600 000 000")).toBe("34600000000");
    expect(whatsappNumber("abc")).toBeNull();
    expect(whatsappUrl("829-555-1234", "Hola ñ")).toBe("https://wa.me/18295551234?text=Hola%20%C3%B1");
    expect(whatsappUrl("809", "Hola")).toBeNull();
  });
});

import { buildNoticeEvents } from "@/modules/notices/pending";

describe("avisos pendientes", () => {
  const today = "2026-12-10";
  const row = (id: string, dueDate: string, customerId = "c1") => ({ id, loanId: "l1", customerId, dueDate, amountDue: "1000.00", amountPaid: "0.00", status: "pending" });

  it("separa vencidas, por vencer y mora; ignora cuotas lejanas", () => {
    const events = buildNoticeEvents({
      today, installments: [row("i1", "2026-12-05"), row("i2", "2026-12-12"), row("i3", "2026-12-30", "c2")],
      fees: [{ installmentId: "i1", loanId: "l1", customerId: "c1", amount: "100.00", amountPaid: "0.00", waivedAmount: "0.00" }], notices: [],
    });
    expect(events.map((e) => `${e.customerId}:${e.kind}`).sort()).toEqual(["c1:aviso_mora", "c1:cuota_vencida", "c1:recordatorio"]);
    const late = events.find((e) => e.kind === "cuota_vencida")!;
    expect(late.daysLate).toBe(5);
    expect(late.installmentId).toBe("i1");
  });

  it("oculta los confirmados como enviados, marca los abiertos y renueva al cambiar la cuota", () => {
    const base = { today, fees: [], installments: [row("i1", "2026-12-05")] };
    expect(buildNoticeEvents({ ...base, notices: [{ id: "n1", customerId: "c1", installmentId: "i1", eventKind: "cuota_vencida", status: "sent" }] })).toEqual([]);
    const opened = buildNoticeEvents({ ...base, notices: [{ id: "n2", customerId: "c1", installmentId: "i1", eventKind: "cuota_vencida", status: "opened" }] });
    expect(opened[0]).toMatchObject({ state: "opened", noticeId: "n2" });
    const next = buildNoticeEvents({ today, fees: [], installments: [row("i9", "2026-12-08")], notices: [{ id: "n1", customerId: "c1", installmentId: "i1", eventKind: "cuota_vencida", status: "sent" }] });
    expect(next[0]).toMatchObject({ state: "pending", installmentId: "i9" });
  });
});
