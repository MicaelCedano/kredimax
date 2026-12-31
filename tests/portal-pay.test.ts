import { describe, expect, it } from "vitest";
import { buildPayInfo } from "@/lib/portal/pay";

describe("WhatsApp de pagos del portal de clientes", () => {
  it("abre el WhatsApp de KrediMax con la cuota que toca", () => {
    const pay = buildPayInfo("Ana Pérez", { dueDate: "2027-01-15", amount: 1000 }, null);
    expect(pay.whatsapp).toBe("18298120404");
    expect(pay.display).toBe("829-812-0404");
    expect(pay.url).toBe(`https://wa.me/18298120404?text=${encodeURIComponent(pay.message)}`);
    expect(pay.message).toContain("Quiero pagar mi cuota de");
  });

  it("usa el mismo número cuando no hay cuota pendiente", () => {
    expect(buildPayInfo("Ana Pérez", null, "Luis").url).toMatch(/^https:\/\/wa\.me\/18298120404\?text=/);
  });
});
