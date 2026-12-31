/**
 * Teléfonos propios de KrediMax. Ninguno puede quedar guardado como teléfono de un cliente:
 * si pasa, los avisos por WhatsApp se abren en el chat de KrediMax en vez del del cliente
 * (le pasó a una clienta el 30 dic 2026 con el 829-812-0404).
 *
 * Si KrediMax cambia o agrega un número, ponlo aquí y en drizzle/0133_block_company_phone.sql.
 */
export const COMPANY_PHONES = [
  { digits: "8298120404", label: "WhatsApp de avisos de KrediMax" },
  { digits: "8292660404", label: "Teléfono de KrediMax en el contrato" },
  { digits: "8299357592", label: "WhatsApp de pagos de KrediMax" },
] as const;

export const COMPANY_PHONE_MESSAGE = "Ese es un número de KrediMax, no del cliente. Escribe el teléfono del cliente.";
export const COMPANY_PHONE_EXISTING_MESSAGE = "La ficha de este cliente tiene un número de KrediMax como teléfono. Corrígelo en su ficha antes de crear la solicitud.";

/**
 * Los 10 dígitos de un número de RD (o de cualquier número del plan norteamericano), sin el 1 del país.
 * Devuelve null si no es un número de 10 dígitos, con o sin el 1 delante.
 */
export function nanpDigits(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return null;
}

/** El número de KrediMax al que corresponde el teléfono, o null si no es de KrediMax. */
export function companyPhoneOf(value: string | null | undefined) {
  const digits = nanpDigits(value);
  return digits ? COMPANY_PHONES.find((phone) => phone.digits === digits) ?? null : null;
}

export function isCompanyPhone(value: string | null | undefined) {
  return companyPhoneOf(value) !== null;
}

/** Compara dos teléfonos sin importar guiones, espacios ni el +1 del país. */
export function samePhone(a: string | null | undefined, b: string | null | undefined) {
  const left = nanpDigits(a) ?? (a ?? "").replace(/\D/g, "");
  const right = nanpDigits(b) ?? (b ?? "").replace(/\D/g, "");
  return left !== "" && left === right;
}

export type NoticePhoneCheck =
  | { kind: "ok" }
  | { kind: "empty" }
  | { kind: "company"; label: string }
  | { kind: "contract-mismatch"; contractPhone: string }
  | { kind: "no-contract-phone" };

/**
 * Revisión del teléfono al que se va a mandar un aviso.
 * - "company": es un número de KrediMax; el aviso no debe abrirse.
 * - "contract-mismatch": no coincide con el teléfono del contrato; se puede enviar, pero hay que confirmarlo.
 * - "no-contract-phone": se esperaba contrato y no tiene teléfono guardado.
 * `contractPhone` undefined significa que en esa pantalla no se compara con el contrato.
 */
export function checkNoticePhone(phone: string | null | undefined, contractPhone?: string | null): NoticePhoneCheck {
  if (!(phone ?? "").replace(/\D/g, "")) return { kind: "empty" };
  const company = companyPhoneOf(phone);
  if (company) return { kind: "company", label: company.label };
  if (contractPhone === undefined) return { kind: "ok" };
  if (!contractPhone || !contractPhone.replace(/\D/g, "") || isCompanyPhone(contractPhone)) return { kind: "no-contract-phone" };
  return samePhone(phone, contractPhone) ? { kind: "ok" } : { kind: "contract-mismatch", contractPhone };
}
