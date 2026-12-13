import { z } from "zod";
import { createSupabaseAdminClient, isUserProvisioningConfigured } from "@/lib/supabase/admin";
import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";

export const runtime = "nodejs";
const schema = z.object({ token: z.string().min(20).max(4096) });

export async function POST(request: Request) {
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: "Token inválido." }, 400);
  const row = { tenant_id: access.membership.tenant_id, user_id: access.userId, token: parsed.data.token, platform: "android", updated_at: new Date().toISOString() };
  // Si el teléfono cambió de usuario, el token ya existía con otro dueño: solo el servidor puede reasignarlo.
  const writer = isUserProvisioningConfigured() ? createSupabaseAdminClient() : access.supabase;
  const { error } = await writer.from("mobile_push_tokens").upsert(row, { onConflict: "token" });
  if (error) return mobileJson({ error: "No se pudo registrar el dispositivo." }, 503);
  return mobileJson({ ok: true });
}

export async function DELETE(request: Request) {
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: "Token inválido." }, 400);
  await access.supabase.from("mobile_push_tokens").delete().eq("token", parsed.data.token).eq("user_id", access.userId);
  return mobileJson({ ok: true });
}
