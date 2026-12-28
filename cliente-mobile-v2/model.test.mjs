import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendario,
  mesDe,
  diaRD,
  dias,
  plazo,
  pendientes,
  mensaje,
  tieneCedula,
  dinero,
  textoSobre,
} from "./model.ts";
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

test("calendario de lunes a domingo, año bisiesto y meses de seis filas", () => {
  const enero = mesDe("2027-01-01");
  assert.equal(enero, mesDe("2026-12-31") + 1);
  assert.equal(calendario([], enero).cells[4].date, "2027-01-01");
  assert.equal(
    calendario([], mesDe("2028-02-01")).cells.filter(Boolean).length,
    29,
  );
  assert.equal(calendario([], mesDe("2026-03-01")).cells.length, 42);
});
test("resumen del mes con abono, dos cuotas el mismo día y otro mes", () => {
  const rows = [
    { dueDate: "2027-01-16", remaining: 0, paid: 900 },
    { dueDate: "2027-01-16", remaining: 700, paid: 200 },
    { dueDate: "2027-02-01", remaining: 900, paid: 0 },
  ];
  const m = calendario(rows, mesDe("2027-01-01"));
  assert.deepEqual([m.paid, m.total, m.remaining], [1, 2, 700]);
  assert.equal(m.cells.find((c) => c?.d === 16).rows.length, 2);
});

test("el texto del nivel es legible sobre su color", () => {
  assert.equal(textoSobre("#B45309"), "#FFFFFF");
  assert.equal(textoSobre("#E5E7EB"), "#1F2937");
  assert.equal(textoSobre(undefined), "#FFFFFF");
  assert.equal(textoSobre("rojo"), "#FFFFFF");
});

test("sin cédula no se arma el mensaje de WhatsApp", () => {
  assert.equal(tieneCedula({ profile: null }), false);
  assert.equal(tieneCedula({ profile: { cedula: "  " } }), false);
  assert.equal(tieneCedula({ profile: { cedula: "000-0000000-0" } }), true);
});
