import { describe, expect, it } from "vitest";
import { closedReason, describeCashHours, formatHour, formatInstantHour, parseCashHours } from "@/modules/cash/hours";

const day = (n: number, opens = "08:00", closes = "18:00") => ({ day: n, opens, closes });
describe("horario de caja", () => {
  it("acepta un horario válido y distingue «sin límite» de «sin dato»", () => {
    expect(parseCashHours(JSON.stringify([day(1), day(6, "08:00", "13:00")]))).toHaveLength(2);
    expect(parseCashHours("[]")).toEqual([]);
    expect(parseCashHours("")).toBeNull();
    expect(parseCashHours(null)).toBeNull();
  });
  it("rechaza horas al revés, días repetidos o inexistentes", () => {
    for (const rows of [[day(1, "18:00", "08:00")], [day(1), day(1)], [day(8)], [day(1, "25:00", "26:00")]]) expect(parseCashHours(JSON.stringify(rows))).toBeNull();
  });
  it("describe los días seguidos juntos", () => {
    expect(describeCashHours([1, 2, 3, 4, 5].map((n) => day(n)).concat(day(6, "08:00", "13:00")))).toBe("Lunes a viernes, 8:00 a. m. a 6:00 p. m. · sábado, 8:00 a. m. a 1:00 p. m.");
    expect(describeCashHours([])).toBe("Sin límite de horario");
  });
  it("usa la hora dominicana", () => {
    expect(formatInstantHour("2026-12-29T23:30:00Z")).toBe("7:30 p. m.");
    expect(formatHour("00:05")).toBe("12:05 a. m.");
  });
  it("explica por qué está cerrada", () => {
    expect(closedReason({ limited: true, open: false, reason: "before", opens: "08:00" })).toContain("abre hoy a las 8:00 a. m.");
    expect(closedReason({ limited: true, open: false, reason: "after", closes: "18:00" })).toContain("cerró automáticamente a las 6:00 p. m.");
    expect(closedReason({ limited: true, open: false, reason: "day_off" })).toBe("Hoy no es día de trabajo");
  });
});
