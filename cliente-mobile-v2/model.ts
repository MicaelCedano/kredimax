export type Cuota = {
  sequence: number;
  dueDate: string;
  due: number;
  paid: number;
  remaining: number;
  state: "paid" | "pending" | "overdue" | "partial";
};
export type Equipo = {
  id: string;
  device: string;
  contractNumber: string | null;
  installments: Cuota[];
  paidCount: number;
  installmentCount: number;
  remaining: number;
};
export type Pago = {
  id: string;
  amount: number;
  receivedAt: string;
  method: string;
  receipt: string | null;
};
export type Resumen = {
  name: string;
  remaining: number;
  lateFees: number;
  loans: Equipo[];
  payments: Pago[];
  pay: { whatsapp: string; display: string };
  profile: null | {
    name: string;
    cedula: string;
    phone: string | null;
    address: string | null;
    seller: string | null;
    since: string;
    level: null | {
      name: string;
      color?: string;
      availableCredit: number;
      creditLimit?: number;
      minDownPaymentPercent?: number;
      allowedTerms?: number[];
      perks?: string[];
      next?: null | {
        name: string;
        color: string;
        creditLimit: number;
        minDownPaymentPercent: number;
        progressPercent: number;
        pending: string[];
      };
    };
  };
};
const formatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const dinero = (n: number) => "RD$ " + formatter.format(n);
const meses = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
const nombres =
  "Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre".split(
    " ",
  );
export function mesDe(iso: string) {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}
export function calendario<C extends Cuota>(cuotas: C[], mes: number) {
  const year = Math.floor(mes / 12),
    month = mes % 12;
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const items = cuotas.filter((c) => mesDe(c.dueDate) === mes);
  const cells = Array.from(
    { length: Math.ceil((offset + count) / 7) * 7 },
    (_, i) => {
      const d = i - offset + 1;
      if (d < 1 || d > count) return null;
      const date = new Date(Date.UTC(year, month, d))
        .toISOString()
        .slice(0, 10);
      const rows = items.filter((c) => c.dueDate === date);
      return {
        date,
        d,
        rows,
        remaining: rows.reduce((sum, c) => sum + c.remaining, 0),
        paid: rows.reduce((sum, c) => sum + c.paid, 0),
      };
    },
  );
  return {
    title: nombres[month] + " " + year,
    cells,
    total: items.length,
    paid: items.filter((c) => !c.remaining).length,
    remaining: items.reduce((sum, c) => sum + c.remaining, 0),
  };
}
// República Dominicana permanece en UTC−4 todo el año.
export const diaRD = (now = new Date()) =>
  new Date(now.getTime() - 14400000).toISOString().slice(0, 10);
export function fecha(iso: string) {
  const [a, m, d] = (iso.length > 10 ? diaRD(new Date(iso)) : iso).split("-");
  return Number(d) + " " + meses[Number(m) - 1] + " " + a;
}
export const dias = (iso: string, hoy: string) =>
  (Date.parse(iso) - Date.parse(hoy)) / 86400000;
export function plazo(n: number) {
  return n === 0
    ? "Vence hoy"
    : n === 1
      ? "Vence mañana"
      : n > 0
        ? "Faltan " + n + " días"
        : n === -1
          ? "1 día de atraso"
          : -n + " días de atraso";
}
export function pendientes(loans: Equipo[]) {
  return loans
    .flatMap((e) =>
      e.installments.filter((c) => c.remaining > 0).map((c) => ({ e, c })),
    )
    .sort((a, b) => a.c.dueDate.localeCompare(b.c.dueDate));
}
/** Primer nombre del vendedor, o null si es una cuenta genérica (Administrador, KrediMax…). */
export function asesorNombre(r: Resumen) {
  const nombre = r.profile?.seller?.trim().split(/\s+/)[0];
  return nombre &&
    !/^(admin|administrador|administradora|kredimax|sistema|usuario|prueba|test)$/i.test(
      nombre,
    )
    ? nombre
    : null;
}
export function mensaje(r: Resumen, e: Equipo, c: Cuota) {
  const asesor = asesorNombre(r);
  return (
    "Hola" +
    (asesor ? " " + asesor : "") +
    ", soy " +
    r.name +
    ". Mi cédula es " +
    r.profile?.cedula +
    ". Quiero pagar " +
    dinero(c.remaining) +
    " por la cuota " +
    c.sequence +
    " del contrato " +
    (e.contractNumber || "sin número (" + e.device + ")") +
    ". ¿Cómo puedo hacer el pago?"
  );
}

/** Pregunta por un abono extra a capital (solo se aplica los días 15 y 30). */
export function mensajeAbono(r: Resumen, e: Equipo) {
  const asesor = asesorNombre(r);
  return (
    "Hola" +
    (asesor ? " " + asesor : "") +
    ", soy " +
    r.name +
    ". Mi cédula es " +
    r.profile?.cedula +
    ". Quiero hacer un abono a capital al contrato " +
    (e.contractNumber || "sin número (" + e.device + ")") +
    ". ¿Cómo lo hago?"
  );
}

/** Color de texto legible sobre el color del nivel (el mismo que usa la web). */
export function textoSobre(hex?: string) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return "#FFFFFF";
  const n = Number.parseInt(hex.slice(1), 16);
  const l =
    (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) /
    255;
  return l > 0.62 ? "#1F2937" : "#FFFFFF";
}

// Recordatorios de cuota. Aquí solo se decide qué avisar; recordatorios.ts lo muestra en el teléfono.
const HORA = 3600000,
  ABRE = 8,
  CIERRA = 20,
  DIAS_ANTES = 3,
  DIAS_ADELANTE = 35; // alcanza la próxima cuota mensual
/** Las 8 a. m. de ese día en RD, en milisegundos. */
const alAbrir = (iso: string) =>
  Date.parse(iso + "T00:00:00Z") + (ABRE + 4) * HORA;
/** Avisos ya dados: clave de la cuota → momento en que salió (o saldrá). */
export type Enviados = Record<string, number>;
export type Aviso = {
  /** En Android hay uno por vencimiento: el de "vence hoy" reemplaza en la pantalla al de días antes. */
  id: string;
  vence: string;
  title: string;
  body: string;
  keys: string[];
  /** null = mostrar ya; si no, a las 8 a. m. porque ahora es de noche. */
  at: number | null;
};
/** De 8 a. m. a 8 p. m. se avisa al momento; de noche se deja para las 8 a. m. siguientes. */
function momento(now: number) {
  const hora = new Date(now - 4 * HORA).getUTCHours();
  if (hora >= ABRE && hora < CIERRA)
    return { at: null, hoy: diaRD(new Date(now)) };
  const hoy = diaRD(new Date(hora < ABRE ? now : now + 24 * HORA));
  return { at: alAbrir(hoy), hoy };
}
const semana = "domingo lunes martes miércoles jueves viernes sábado".split(
  " ",
);
const diaYMes = (iso: string) =>
  Number(iso.slice(8, 10)) +
  " de " +
  nombres[Number(iso.slice(5, 7)) - 1].toLowerCase();
function cuando(iso: string, hoy: string) {
  const n = dias(iso, hoy);
  if (n === 0) return "hoy";
  if (n === 1) return "mañana";
  const d = new Date(iso + "T00:00:00Z");
  return "el " + semana[d.getUTCDay()] + " " + diaYMes(iso);
}
/**
 * Avisos que tocan ahora: uno en los 3 días antes de vencer y otro el mismo día, por cuota sin saldar.
 * No llevan nombre, monto ni equipo, porque la pantalla bloqueada la puede ver cualquiera.
 */
export function avisos(loans: Equipo[], enviados: Enviados, now: number) {
  const { at, hoy } = momento(now);
  const porFecha = new Map<string, string[]>();
  for (const { e, c } of pendientes(loans)) {
    const n = dias(c.dueDate, hoy);
    if (n < 0 || n > DIAS_ANTES) continue;
    const key = [c.dueDate, n ? "antes" : "hoy", e.id, c.sequence].join("|");
    if (enviados[key] !== undefined) continue;
    porFecha.set(c.dueDate, [...(porFecha.get(c.dueDate) ?? []), key]);
  }
  return [...porFecha].map(([vence, keys]): Aviso => {
    const una = keys.length === 1;
    return {
      id: "cuota-" + vence,
      vence,
      keys,
      at,
      title: una
        ? "Tu cuota vence " + cuando(vence, hoy)
        : "Tienes " + keys.length + " cuotas que vencen " + cuando(vence, hoy),
      body: una
        ? "Abre KrediMax para ver los detalles. Si ya la pagaste, no tienes que hacer nada."
        : "Abre KrediMax para ver los detalles. Si ya las pagaste, no tienes que hacer nada.",
    };
  });
}
/**
 * Avisos para iPhone: quedan puestos a las 8 a. m. de 3 días antes y del día que vence, hasta 35 días adelante.
 * Saldrán sin poder consultar el servidor. Por eso dicen la fecha de la cuota y no afirman que la deba.
 */
export function programados(loans: Equipo[], enviados: Enviados, now: number) {
  const ahora = momento(now),
    proxima = ahora.at ?? alAbrir(diaRD(new Date(now + 24 * HORA)));
  const porId = new Map<string, Aviso>();
  for (const { e, c } of pendientes(loans)) {
    const vence = c.dueDate,
      dia = alAbrir(vence);
    if (dia <= now || dia > now + DIAS_ADELANTE * 24 * HORA) continue;
    const antes = Math.max(dia - DIAS_ANTES * 24 * HORA, proxima);
    for (const [tipo, at] of [
      ["antes", antes],
      ["hoy", dia],
    ] as const) {
      const key = [vence, tipo, e.id, c.sequence].join("|");
      if ((tipo === "antes" && at >= dia) || enviados[key] !== undefined)
        continue;
      const id = "cuota-" + vence + "-" + tipo;
      const keys = [...(porId.get(id)?.keys ?? []), key];
      const una = keys.length === 1;
      const d = semana[new Date(vence + "T00:00:00Z").getUTCDay()];
      porId.set(id, {
        id,
        vence,
        keys,
        at,
        title: "Recordatorio de cuota",
        body:
          (una ? "Tienes una cuota" : "Tienes " + keys.length + " cuotas") +
          " con fecha " +
          (tipo === "hoy" ? "de hoy, " : "del " + d + " ") +
          diaYMes(vence) +
          (una
            ? ". Si ya la pagaste, no tienes que hacer nada."
            : ". Si ya las pagaste, no tienes que hacer nada."),
      });
    }
  }
  return [...porId.values()];
}
/**
 * Lo ya avisado que sigue valiendo. Lo programado que aún no sale (`enEspera`, por su clave)
 * se vuelve a decidir con los datos nuevos.
 */
export function avisados(
  enviados: Enviados,
  enEspera: string[],
  now: number,
): Enviados {
  const hoy = diaRD(new Date(now));
  return Object.fromEntries(
    Object.entries(enviados).filter(([key, at]) => {
      // El teléfono puede sacar el aviso de las 8 unos minutos tarde: si sigue en espera, no ha salido.
      return at <= now && key.slice(0, 10) >= hoy && !enEspera.includes(key);
    }),
  );
}
/** Un aviso en pantalla sobra si su fecha ya pasó o si todas las cuotas de ese día se saldaron. */
export function avisoVigente(loans: Equipo[], vence: string, now: number) {
  return (
    vence >= diaRD(new Date(now)) &&
    pendientes(loans).some(({ c }) => c.dueDate === vence)
  );
}
