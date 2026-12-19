import { loadPortalData } from "@/lib/portal/data.server";
import { portalJson, requirePortalToken } from "@/lib/portal/api.server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { session } = await requirePortalToken(request);
  if (!session) return portalJson({ error: "Tu sesión venció. Entra otra vez." }, 401);
  if (session.mustChange) return portalJson({ error: "Primero cambia tu clave.", reason: "must-change" }, 403);
  try {
    const data = await loadPortalData(session.customerId, session.tenantId);
    return portalJson({ name: session.fullName, ...data });
  } catch {
    return portalJson({ error: "No pudimos cargar tu información. Inténtalo otra vez." }, 503);
  }
}
