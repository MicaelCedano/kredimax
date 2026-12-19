import { loadPortalData } from "@/lib/portal/data.server";
import { portalJson, requirePortalToken } from "@/lib/portal/api.server";
import { buildPayInfo } from "@/lib/portal/pay";
import { loadPortalProfile } from "@/lib/portal/profile.server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { session } = await requirePortalToken(request);
  if (!session) return portalJson({ error: "Tu sesión venció. Entra otra vez.", reason: "expired" }, 401);
  if (session.mustChange) return portalJson({ error: "Primero cambia tu clave.", reason: "must-change" }, 403);
  try {
    const [data, profile] = await Promise.all([loadPortalData(session.customerId, session.tenantId), loadPortalProfile(session.customerId)]);
    return portalJson({ name: session.fullName, ...data, profile, pay: buildPayInfo(session.fullName, data.next, profile?.seller ?? null) });
  } catch {
    return portalJson({ error: "No pudimos cargar tu información. Inténtalo otra vez." }, 503);
  }
}
