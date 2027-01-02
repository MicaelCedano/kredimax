import "server-only";
import { getPortalSessionByToken, renewPortalSession } from "./auth.server";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export function portalJson(body: unknown, status = 200) { return Response.json(body, { status, headers }); }

export function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

/** Sesión del cliente a partir del token Bearer de la app. Usarla la mantiene abierta. */
export async function requirePortalToken(request: Request) {
  const token = bearerToken(request);
  const session = await getPortalSessionByToken(token);
  if (session) await renewPortalSession(token);
  return { token, session };
}
