import "server-only";
import { createClient } from "@supabase/supabase-js";
import { resolveTenantAccess } from "@/lib/security/tenant-access";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export function mobileJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noStore });
}

export function mobileClient(accessToken?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase no está configurado.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(accessToken ? { global: { headers: { Authorization: `Bearer ${accessToken}` } } } : {}),
  });
}

/** Igual que getTenantAccess pero con token Bearer (la app no usa cookies). */
export async function getMobileAccess(request: Request, permission: string) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return { ok: false as const, reason: "unauthenticated" as const };
  let supabase;
  try { supabase = mobileClient(token); } catch { return { ok: false as const, reason: "unavailable" as const }; }
  const { data } = await supabase.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (!userId) return { ok: false as const, reason: "unauthenticated" as const };
  const tenantHeader = request.headers.get("x-kredimax-tenant") ?? undefined;
  const tenantId = tenantHeader && uuid.test(tenantHeader) ? tenantHeader : undefined;
  return resolveTenantAccess(supabase, userId, tenantId, permission);
}

export function mobileAccessError(reason: string, forbidden = "Tu usuario no tiene permiso para aprobar solicitudes.") {
  const status = reason === "unauthenticated" ? 401 : reason === "unavailable" ? 503 : reason === "tenant-selection-required" ? 409 : 403;
  const message = reason === "unauthenticated" ? "Tu sesión venció. Inicia sesión otra vez."
    : reason === "unavailable" ? "No se pudo consultar el servidor. Inténtalo otra vez."
    : reason === "tenant-selection-required" ? "Tu usuario pertenece a varias empresas."
    : forbidden;
  return mobileJson({ error: message, reason }, status);
}

/** Número de página de la consulta, con los mismos límites que la web. */
export function pageParam(value: string | null) {
  return Math.max(1, Math.min(100_000, Number.parseInt(value ?? "1", 10) || 1));
}
