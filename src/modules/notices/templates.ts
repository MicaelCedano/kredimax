// Plantillas de avisos por WhatsApp: variables, textos por defecto y utilidades puras.

export const NOTICE_VARIABLES = [
  { key: "nombre", label: "Nombre del cliente" },
  { key: "monto", label: "Monto de la cuota (o del atraso, si hay)" },
  { key: "fecha_vencimiento", label: "Fecha de la cuota pendiente más antigua" },
  { key: "dias_atraso", label: "Días de atraso" },
  { key: "mora", label: "Mora pendiente" },
  { key: "saldo", label: "Saldo pendiente de cuotas" },
  { key: "numero_prestamo", label: "Número de contrato" },
  { key: "empresa", label: "Nombre de la empresa" },
  { key: "recibo", label: "Número del último recibo" },
  { key: "monto_pago", label: "Monto del último pago" },
] as const;

export type NoticeVariableKey = (typeof NOTICE_VARIABLES)[number]["key"];
export type NoticeVars = Record<NoticeVariableKey, string | null>;
export type NoticeTemplate = { key: string; name: string; body: string };

export const DEFAULT_NOTICE_TEMPLATES: readonly NoticeTemplate[] = [
  { key: "recordatorio", name: "Recordatorio antes del vencimiento", body: "Hola {nombre}, te saludamos de {empresa}. Te recordamos que tu cuota de {monto} del contrato {numero_prestamo} vence el {fecha_vencimiento}. Cualquier duda, estamos a la orden. ¡Gracias!" },
  { key: "cuota_vencida", name: "Cuota vencida", body: "Hola {nombre}, de parte de {empresa}. Tu cuota de {monto} venció el {fecha_vencimiento} y lleva {dias_atraso} días de atraso. Por favor, ponte al día o escríbenos para coordinar tu pago. ¡Gracias!" },
  { key: "aviso_mora", name: "Aviso de mora", body: "Hola {nombre}, de {empresa}. Tu contrato {numero_prestamo} tiene {dias_atraso} días de atraso y una mora de {mora}. Escríbenos y vemos cómo ayudarte a regularizar tu cuenta." },
  { key: "pago_recibido", name: "Pago recibido", body: "Hola {nombre}, de {empresa}. Recibimos tu pago de {monto_pago}. Tu recibo es el {recibo}. ¡Gracias por tu puntualidad!" },
  { key: "saldo_pendiente", name: "Saldo pendiente", body: "Hola {nombre}, de {empresa}. Tu saldo pendiente del contrato {numero_prestamo} es de {saldo}. Quedamos a la orden para cualquier consulta." },
];

export const TEMPLATE_BODY_MAX = 1000;
const VARIABLE_KEYS = new Set<string>(NOTICE_VARIABLES.map((item) => item.key));
const TOKEN = /\{([a-z_]+)\}/g;

/** Variables reconocidas que usa el texto. */
export function variablesUsed(body: string): NoticeVariableKey[] {
  const found = new Set<NoticeVariableKey>();
  for (const match of body.matchAll(TOKEN)) if (VARIABLE_KEYS.has(match[1])) found.add(match[1] as NoticeVariableKey);
  return [...found];
}

/** Variables con forma {algo} que no existen (probable error de escritura). */
export function unknownVariables(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(TOKEN)) if (!VARIABLE_KEYS.has(match[1])) found.add(match[1]);
  return [...found];
}

/** Rellena las variables; los datos que faltan quedan como «—» y se reportan en `missing`. */
export function renderNotice(body: string, vars: NoticeVars) {
  const missing = new Set<NoticeVariableKey>();
  const text = body.replace(TOKEN, (token, key: string) => {
    if (!VARIABLE_KEYS.has(key)) return token;
    const value = vars[key as NoticeVariableKey];
    if (value === null || value === undefined || value === "") { missing.add(key as NoticeVariableKey); return "—"; }
    return value;
  });
  return { text, missing: [...missing] };
}

/** Plantillas por defecto con los textos guardados por la empresa encima. */
export function mergeTemplates(saved: readonly NoticeTemplate[]): NoticeTemplate[] {
  const byKey = new Map(saved.map((item) => [item.key, item]));
  return DEFAULT_NOTICE_TEMPLATES.map((item) => {
    const override = byKey.get(item.key);
    return override ? { key: item.key, name: item.name, body: override.body } : { ...item };
  });
}

/** Número para wa.me en formato internacional (RD: 10 dígitos → 1 + número). */
export function whatsappNumber(value: string) {
  const trimmed = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (!trimmed.startsWith("+") && digits.length === 10) return `1${digits}`;
  if (trimmed.startsWith("+") && digits.length >= 8 && digits.length <= 15) return digits;
  if (digits.length === 11 && digits.startsWith("1")) return digits;
  return null;
}

export function whatsappUrl(phone: string, message: string) {
  const number = whatsappNumber(phone);
  const text = message.trim();
  return number && text ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}
