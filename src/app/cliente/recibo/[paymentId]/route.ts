import { getPortalSession } from "@/lib/portal/auth.server";
import { receiptResponse } from "@/lib/portal/receipt-response.server";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  const session = await getPortalSession();
  if (!session || session.mustChange) return new Response("Inicia sesión para ver tu recibo.", { status: 401 });
  return receiptResponse(session.customerId, (await params).paymentId);
}
