import { z } from "zod";
import { mobileClient, mobileJson } from "@/lib/mobile/access.server";
import { resolveTenantAccess } from "@/lib/security/tenant-access";

export const runtime = "nodejs";
const schema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(256) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: "Escribe tu correo y contraseña." }, 400);
  let client;
  try { client = mobileClient(); } catch { return mobileJson({ error: "El servidor no está configurado." }, 503); }
  const { data, error } = await client.auth.signInWithPassword(parsed.data);
  if (error || !data.session || !data.user) return mobileJson({ error: "Correo o contraseña incorrectos." }, 401);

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
