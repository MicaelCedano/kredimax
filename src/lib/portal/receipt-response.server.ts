import "server-only";
import { buildReceiptPdf } from "./receipt-pdf";
import { loadPortalReceipt } from "./receipt.server";

/** Respuesta PDF (descarga) o 404 si el recibo no es de ese cliente. */
export async function receiptResponse(customerId: string, paymentId: string) {
  let receipt;
  try { receipt = await loadPortalReceipt(customerId, paymentId); } catch { return new Response("No se pudo cargar el recibo.", { status: 503 }); }
  if (!receipt) return new Response("Recibo no encontrado.", { status: 404 });
  const pdf = await buildReceiptPdf(receipt);
  const name = `recibo-${(receipt.receiptNumber ?? receipt.paymentId.slice(0, 8)).replace(/[^A-Za-z0-9_-]/g, "")}.pdf`;
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
}
