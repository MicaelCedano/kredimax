import { receiptResponse } from "@/lib/portal/receipt-response.server";
import { verifyReceiptToken } from "@/lib/portal/receipt-token.server";

export const runtime = "nodejs";

// Enlace de un solo uso práctico (5 min) que la app abre en el navegador del teléfono para descargar el PDF.
export async function GET(request: Request) {
  let claims = null;
  try { claims = verifyReceiptToken(new URL(request.url).searchParams.get("t") ?? ""); } catch { /* sin llave configurada */ }
  if (!claims) return new Response("El enlace venció. Vuelve a la app y toca el recibo otra vez.", { status: 410 });
  return receiptResponse(claims.customerId, claims.paymentId);
}
