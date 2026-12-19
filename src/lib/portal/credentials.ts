import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
export const SESSION_DAYS = 14;
export const MIN_PASSWORD_LENGTH = 8;

/** Cédula dominicana: 11 dígitos. Acepta guiones y espacios. */
export function normalizeCedula(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  return digits.length === 11 ? digits : null;
}

/** Clave inicial del cliente: los últimos 4 dígitos de la cédula. */
export function initialPassword(cedulaDigits: string): string {
  return cedulaDigits.slice(-4);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newSessionToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

/** Reglas de la clave nueva; devuelve el mensaje de error o null si sirve. */
export function validateNewPassword(password: string, cedulaDigits: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (password.length > 128) return "La clave es demasiado larga.";
  if (password === cedulaDigits || password === initialPassword(cedulaDigits)) return "Elige una clave distinta a tu cédula.";
  if (/^(.)\1+$/.test(password)) return "Elige una clave menos obvia.";
  return null;
}
