import { z } from "zod";
import { portalLogin } from "@/lib/portal/auth.server";
import { portalJson } from "@/lib/portal/api.server";

export const runtime = "nodejs";
const schema = z.object({ cedula: z.string().trim().min(1).max(20), password: z.string().min(1).max(128) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return portalJson({ error: "Escribe tu cédula y tu clave." }, 400);
  const result = await portalLogin(parsed.data.cedula, parsed.data.password, false);
  if (!result.ok) {
    if (result.reason === "locked") return portalJson({ error: `Demasiados intentos. Espera ${result.minutes} minutos e inténtalo otra vez.` }, 429);
    if (result.reason === "unavailable") return portalJson({ error: "No se pudo conectar. Inténtalo en unos minutos." }, 503);
    return portalJson({ error: "Cédula o clave incorrecta." }, 401);
  }
  return portalJson({ token: result.token, mustChange: result.mustChange });
}
