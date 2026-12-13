import { z } from "zod";
import { mobileClient, mobileJson } from "@/lib/mobile/access.server";

export const runtime = "nodejs";
const schema = z.object({ refreshToken: z.string().min(10).max(4096) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: "Sesión inválida." }, 400);
  let client;
  try { client = mobileClient(); } catch { return mobileJson({ error: "El servidor no está configurado." }, 503); }
  const { data, error } = await client.auth.refreshSession({ refresh_token: parsed.data.refreshToken });
  if (error || !data.session) return mobileJson({ error: "Tu sesión venció. Inicia sesión otra vez." }, 401);
  return mobileJson({ accessToken: data.session.access_token, refreshToken: data.session.refresh_token, expiresAt: data.session.expires_at ?? null });
}
