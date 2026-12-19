import { portalLogout } from "@/lib/portal/auth.server";
import { bearerToken, portalJson } from "@/lib/portal/api.server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const token = bearerToken(request);
  if (token) await portalLogout(token);
  return portalJson({ ok: true });
}
