import { portalJson, requirePortalToken } from "@/lib/portal/api.server";
import { signReceiptToken } from "@/lib/portal/receipt-token.server";
import { loadPortalReceipt } from "@/lib/portal/receipt.server";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  const { session } = await requirePortalToken(request);
  if (!session || session.mustChange) return portalJson({ error: "Tu sesión venció. Entra otra vez.", reason: "expired" }, 401);
  const { paymentId } = await params;
  try {
    // Se comprueba aquí que el recibo es de este cliente antes de firmar el enlace.
    if (!(await loadPortalReceipt(session.customerId, paymentId))) return portalJson({ error: "No encontramos ese recibo." }, 404);
    const url = new URL("/api/cliente/recibo", request.url);
    url.searchParams.set("t", signReceiptToken(session.customerId, paymentId));
    return portalJson({ url: url.toString() });
  } catch {
    return portalJson({ error: "No pudimos preparar el recibo. Inténtalo otra vez." }, 503);
  }
}
