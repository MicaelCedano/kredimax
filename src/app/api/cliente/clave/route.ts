import { z } from "zod";
import { portalChangePassword } from "@/lib/portal/auth.server";
import { portalJson, requirePortalToken } from "@/lib/portal/api.server";

export const runtime = "nodejs";
const schema = z.object({ current: z.string().min(1).max(128), next: z.string().min(1).max(128) });

export async function POST(request: Request) {
  const { token, session } = await requirePortalToken(request);
  if (!session) return portalJson({ error: "Tu sesión venció. Entra otra vez." }, 401);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return portalJson({ error: "Escribe tu clave actual y la nueva." }, 400);
  const error = await portalChangePassword(session, parsed.data.current, parsed.data.next, token);
  if (error) return portalJson({ error }, 400);
  return portalJson({ ok: true });
}
