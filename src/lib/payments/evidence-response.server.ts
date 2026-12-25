import type { SupabaseClient } from "@supabase/supabase-js";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Access = { ok: true; supabase: SupabaseClient; membership: { tenant_id: string } } | { ok: false; reason: string };

/** Imagen adjunta a un pago. `resolve` valida el permiso con cookies (web) o con Bearer (app). */
export async function evidenceResponse(paymentId: string, resolve: (permission: string) => Promise<Access>) {
  if (!uuid.test(paymentId)) return new Response(null, { status: 404, headers });
  const access = await resolve("payments.read");
  if (!access.ok) return new Response(null, { status: access.reason === "unauthenticated" ? 401 : 403, headers });
  const { data, error } = await access.supabase.from("payment_evidence").select("image_data").eq("tenant_id", access.membership.tenant_id).eq("payment_id", paymentId).maybeSingle();
  if (error) return new Response(null, { status: 503, headers });
  if (!data) return new Response(null, { status: 404, headers });
  const bytes = Buffer.from(String(data.image_data).replace(/^\\x/, ""), "hex");
  return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": "image/webp", "Content-Length": String(bytes.length) } });
}
