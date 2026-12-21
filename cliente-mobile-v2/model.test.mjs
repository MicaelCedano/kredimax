import { test } from "node:test";
import assert from "node:assert/strict";
import { diaRD, dias, plazo, pendientes, mensaje, dinero } from "./model.ts";
test("fecha de negocio y cambio de año", () => {
  assert.equal(diaRD(new Date("2027-01-01T03:59Z")), "2026-12-31");
  assert.equal(dias("2027-01-01", "2026-12-31"), 1);
  assert.equal(plazo(-1), "1 día de atraso");
  assert.equal(plazo(0), "Vence hoy");
});
test("omite pagadas y condonadas y prioriza el saldo vencido de otro equipo", () => {
  const a = {
    installments: [
      { remaining: 0, dueDate: "2026-01-01" },
      { remaining: 2500, dueDate: "2026-02-12" },
    ],
  };
  const b = {
    contractNumber: "KM123",
    installments: [
      { remaining: 1500.51, dueDate: "2026-02-01", sequence: 2, paid: 999.49 },
    ],
  };
  const list = pendientes([a, b]);
  assert.equal(list.length, 2);
  assert.equal(list[0].e, b);
  const text = mensaje(
    { name: "Ana", profile: { cedula: "000-0000000-0" } },
    b,
    list[0].c,
  );
  for (const s of ["KM123", "000-0000000-0", "RD$ 1,500.51"])
    assert.ok(text.includes(s));
  assert.equal(dinero(0), "RD$ 0.00");
  assert.deepEqual(pendientes([]), []);
});
