import { evidenceResponse } from "@/lib/payments/evidence-response.server";
import { getTenantAccess } from "@/lib/security/tenant-access";

export const runtime = "nodejs";
export async function GET(_request: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  return evidenceResponse((await params).paymentId, getTenantAccess);
}
