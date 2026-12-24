import { z } from "zod";
import { mobileClient, mobileJson } from "@/lib/mobile/access.server";
import { resolveTenantAccess } from "@/lib/security/tenant-access";
import { resolveLoginEmail } from "@/lib/auth/login-email";

export const runtime = "nodejs";
const schema = z.object({ email: z.string().trim().min(1).max(254), password: z.string().min(1).max(256) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  const email = parsed.success ? resolveLoginEmail(parsed.data.email) : null;
  if (!parsed.success || !email || email.length > 254) return mobileJson({ error: "Escribe un usuario o correo y una contraseña válidos." }, 400);
  let client;
  try { client = mobileClient(); } catch { return mobileJson({ error: "El servidor no está configurado." }, 503); }
  const { data, error } = await client.auth.signInWithPassword({ email, password: parsed.data.password });
  if (error || !data.session || !data.user) return mobileJson({ error: "No se pudo iniciar sesión. Verifica tus datos e inténtalo otra vez." }, 401);

  const authed = mobileClient(data.session.access_token);
  const { data: memberships } = await authed.from("tenant_memberships").select("tenant_id,role,branch_id").eq("user_id", data.user.id).eq("status", "active");
  for (const membership of memberships ?? []) {
    const access = await resolveTenantAccess(authed, data.user.id, membership.tenant_id, "financing.approve");
    if (!access.ok) continue;
    const meta = data.user.user_metadata as { full_name?: string; name?: string } | null;
    return mobileJson({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at ?? null,
      tenantId: membership.tenant_id,
      role: membership.role,
      name: meta?.full_name ?? meta?.name ?? data.user.email ?? "",
    });
  }
  return mobileJson({ error: "Tu usuario no tiene permiso para aprobar solicitudes." }, 403);
}
