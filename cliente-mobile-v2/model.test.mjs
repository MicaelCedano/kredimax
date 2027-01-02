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
  dinero,
  textoSobre,
  avisos,
  avisados,
  avisoVigente,
  programados,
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

// Hora de República Dominicana (UTC−4) a milisegundos.
const rd = (iso) => Date.parse(iso + ":00-04:00");
const equipo = (id, ...cuotas) => ({
  id,
  device: "Equipo " + id,
  contractNumber: "KM-" + id,
  installments: cuotas.map(([dueDate, remaining], i) => ({
    sequence: i + 1,
    dueDate,
    remaining,
  })),
});
const marcar = (lista, now) =>
  Object.fromEntries(lista.flatMap((a) => a.keys.map((k) => [k, a.at ?? now])));

test("avisa una vez en los 3 días antes y otra el día que vence", () => {
  const loans = [equipo("a", ["2027-01-15", 2000], ["2027-02-15", 2000])];
  assert.deepEqual(avisos(loans, {}, rd("2027-01-11T10:00")), []);
  const antes = rd("2027-01-12T10:00");
  const [a] = avisos(loans, {}, antes);
  assert.equal(a.title, "Tu cuota vence el viernes 15 de enero");
  assert.equal(a.at, null);
  const enviados = marcar([a], antes);
  const manana = rd("2027-01-14T10:00");
  assert.equal(avisos(loans, {}, manana)[0].title, "Tu cuota vence mañana");
  assert.deepEqual(avisos(loans, avisados(enviados, [], manana), manana), []);
  const dia = rd("2027-01-15T09:00");
  const [b] = avisos(loans, avisados(enviados, [], dia), dia);
  assert.equal(b.title, "Tu cuota vence hoy");
  assert.equal(b.id, a.id); // reemplaza al anterior en la pantalla
  Object.assign(enviados, marcar([b], dia));
  const tarde = rd("2027-01-15T15:00");
  assert.deepEqual(avisos(loans, avisados(enviados, [], tarde), tarde), []);
});
test("no avisa cuotas saldadas ni atrasadas, y sí las que tienen un abono", () => {
  const now = rd("2027-01-15T09:00");
  const de = (cuota) => avisos([equipo("a", cuota)], {}, now).length;
  assert.equal(de(["2027-01-15", 0]), 0);
  assert.equal(de(["2027-01-14", 2000]), 0);
  assert.equal(de(["2027-01-15", 500]), 1);
  assert.deepEqual(avisos([], {}, now), []);
});
test("el texto no lleva monto, equipo ni contrato y junta las cuotas del mismo día", () => {
  const now = rd("2027-01-15T09:00");
  const lista = avisos(
    [equipo("a", ["2027-01-15", 1234.5]), equipo("b", ["2027-01-15", 900])],
    {},
    now,
  );
  assert.equal(lista.length, 1);
  assert.equal(lista[0].title, "Tienes 2 cuotas que vencen hoy");
  for (const dato of ["RD$", "1,234", "900", "Equipo", "KM-"])
    assert.ok(!(lista[0].title + lista[0].body).includes(dato));
});
test("de noche se deja para las 8 a. m. y cuenta los días desde esa mañana", () => {
  const loans = [equipo("a", ["2027-01-01", 2000])];
  const ocho = rd("2027-01-01T08:00");
  for (const noche of [
    "2026-12-31T20:00",
    "2026-12-31T23:59",
    "2027-01-01T00:30",
    "2027-01-01T07:59",
  ]) {
    const [a] = avisos(loans, {}, rd(noche));
    assert.equal(a.at, ocho);
    assert.equal(a.title, "Tu cuota vence hoy");
  }
  assert.equal(avisos(loans, {}, ocho)[0].at, null);
  assert.equal(avisos(loans, {}, rd("2026-12-31T19:59"))[0].at, null);
});
test("lo programado para la mañana se decide otra vez: si pagó, no sale", () => {
  const noche = rd("2027-01-14T21:00"),
    madrugada = rd("2027-01-15T03:00"),
    despues = rd("2027-01-15T08:05");
  const lista = avisos([equipo("a", ["2027-01-15", 2000])], {}, noche);
  const enviados = marcar(lista, noche);
  assert.deepEqual(avisados(enviados, Object.keys(enviados), madrugada), {});
  const pagado = [equipo("a", ["2027-01-15", 0])];
  assert.deepEqual(
    avisos(
      pagado,
      avisados(enviados, Object.keys(enviados), madrugada),
      madrugada,
    ),
    [],
  );
  // A las 8:05 ya salió, salvo que el teléfono lo tenga todavía en espera.
  assert.deepEqual(avisados(enviados, [], despues), enviados);
  assert.deepEqual(avisados(enviados, Object.keys(enviados), despues), {});
});
test("si cambia la fecha avisa con la nueva, y lo viejo se olvida", () => {
  const now = rd("2027-01-15T09:00");
  const enviados = marcar(
    avisos([equipo("a", ["2027-01-15", 2000])], {}, now),
    now,
  );
  const movida = [equipo("a", ["2027-01-18", 2000])];
  assert.equal(
    avisos(movida, avisados(enviados, [], now), now)[0].title,
    "Tu cuota vence el lunes 18 de enero",
  );
  assert.deepEqual(avisados(enviados, [], rd("2027-01-16T09:00")), {});
});
test("un aviso en pantalla sobra al pagar o al pasar la fecha", () => {
  const debe = [equipo("a", ["2027-01-15", 2000])],
    pagado = [equipo("a", ["2027-01-15", 0])];
  const now = rd("2027-01-15T18:00");
  assert.equal(avisoVigente(debe, "2027-01-15", now), true);
  assert.equal(avisoVigente(pagado, "2027-01-15", now), false);
  assert.equal(avisoVigente(debe, "2027-01-15", rd("2027-01-16T00:01")), false);
});

test("iPhone: deja puestos los dos avisos con fecha y sin afirmar que debe", () => {
  const now = rd("2027-01-02T14:00");
  const loans = [
    equipo("a", ["2027-01-15", 1234], ["2027-02-15", 1234], ["2027-01-05", 0]),
  ];
  const lista = programados(loans, {}, now);
  assert.deepEqual(
    lista.map((a) => a.at),
    [rd("2027-01-12T08:00"), rd("2027-01-15T08:00")],
  );
  assert.deepEqual(
    lista.map((a) => a.body),
    [
      "Tienes una cuota con fecha del viernes 15 de enero. Si ya la pagaste, no tienes que hacer nada.",
      "Tienes una cuota con fecha de hoy, 15 de enero. Si ya la pagaste, no tienes que hacer nada.",
    ],
  );
  assert.equal(new Set(lista.map((a) => a.id)).size, 2);
  const dos = [loans[0], equipo("b", ["2027-01-15", 900])];
  const juntas = programados(dos, {}, now);
  assert.equal(juntas.length, 2);
  assert.match(
    juntas[1].body,
    /^Tienes 2 cuotas con fecha de hoy, 15 de enero\. Si ya las pagaste/,
  );
});
test("iPhone: al abrir la app rehace lo puesto sin repetir lo que ya salió", () => {
  const loans = [equipo("a", ["2027-01-15", 2000])];
  const inicio = rd("2027-01-02T14:00");
  const enviados = marcar(programados(loans, {}, inicio), inicio);
  const [antes, hoy] = Object.keys(enviados);
  // Entre los dos avisos: salió el primero y el segundo sigue en espera.
  const medio = rd("2027-01-13T10:00");
  const quedan = avisados(enviados, [hoy], medio);
  assert.deepEqual(Object.keys(quedan), [antes]);
  const otra = programados(loans, quedan, medio);
  assert.deepEqual(
    otra.map((a) => a.keys),
    [[hoy]],
  );
  // Si pagó, no queda nada puesto.
  assert.deepEqual(
    programados([equipo("a", ["2027-01-15", 0])], quedan, medio),
    [],
  );
  // El día que vence, después de las 8, ya no hay nada que poner.
  assert.deepEqual(programados(loans, {}, rd("2027-01-15T08:00")), []);
});
test("iPhone: si abre la app ya dentro de los 3 días, el primero sale la mañana siguiente", () => {
  const loans = [equipo("a", ["2027-01-15", 2000])];
  const horas = (iso) => programados(loans, {}, rd(iso)).map((a) => a.at);
  const manana = rd("2027-01-14T08:00"),
    dia = rd("2027-01-15T08:00");
  assert.deepEqual(horas("2027-01-13T10:00"), [manana, dia]);
  assert.deepEqual(horas("2027-01-13T22:00"), [manana, dia]);
  assert.deepEqual(horas("2027-01-14T07:00"), [manana, dia]);
  assert.deepEqual(horas("2027-01-14T10:00"), [dia]);
  assert.deepEqual(horas("2027-01-14T23:00"), [dia]);
  assert.deepEqual(horas("2027-01-15T06:00"), [dia]);
});
