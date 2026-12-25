// Copia de src/modules/notices/templates.ts de la web (tests/mobile-shared.test.ts comprueba que coincidan).
export type NoticeTemplate = { key: string; name: string; body: string };
export type NoticeVars = Record<string, string | null>;

/** Rellena las variables; los datos que faltan quedan como «—» y se devuelven en `missing`. */
export function renderNotice(body: string, vars: NoticeVars) {
  const missing = new Set<string>();
  const text = body.replace(/\{([a-z_]+)\}/g, (token, key: string) => {
    if (!(key in vars)) return token;
    const value = vars[key];
    if (!value) { missing.add(key); return "—"; }
    return value;
  });
  return { text, missing: [...missing] };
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
