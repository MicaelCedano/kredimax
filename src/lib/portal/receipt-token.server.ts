import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_MS = 5 * 60 * 1000;

function key() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("Falta la llave del servidor.");
  return createHmac("sha256", secret).update("kredimax-portal-receipt-v1").digest();
}

/** Enlace corto para descargar un recibo desde el navegador del teléfono (que no puede mandar el token Bearer). */
export function signReceiptToken(customerId: string, paymentId: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ c: customerId, p: paymentId, e: now + TTL_MS })).toString("base64url");
  const sig = createHmac("sha256", key()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyReceiptToken(token: string, now = Date.now()): { customerId: string; paymentId: string } | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", key()).update(payload).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { c?: string; p?: string; e?: number };
    if (typeof data.c !== "string" || typeof data.p !== "string" || typeof data.e !== "number" || data.e < now) return null;
    return { customerId: data.c, paymentId: data.p };
  } catch { return null; }
}
