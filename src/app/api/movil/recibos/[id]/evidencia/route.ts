import { getMobileAccess } from "@/lib/mobile/access.server";
import { evidenceResponse } from "@/lib/payments/evidence-response.server";

export const runtime = "nodejs";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return evidenceResponse((await params).id, (permission) => getMobileAccess(request, permission));
}
