import "server-only";
import { createClient } from "@supabase/supabase-js";
import { resolveMembership, resolveTenantAccess } from "@/lib/security/tenant-access";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => uuid.test(value);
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

export function bearerToken(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

async function mobileSession(request: Request) {
  const token = bearerToken(request);
  if (!token) return { ok: false as const, reason: "unauthenticated" as const };
  let supabase;
  try { supabase = mobileClient(token); } catch { return { ok: false as const, reason: "unavailable" as const }; }
  const { data } = await supabase.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (!userId) return { ok: false as const, reason: "unauthenticated" as const };
  const tenantHeader = request.headers.get("x-kredimax-tenant") ?? undefined;
  return { ok: true as const, supabase, userId, tenantId: tenantHeader && uuid.test(tenantHeader) ? tenantHeader : undefined };
}

/** Igual que getTenantAccess pero con token Bearer (la app no usa cookies). */
export async function getMobileAccess(request: Request, permission: string) {
  const session = await mobileSession(request);
  return session.ok ? resolveTenantAccess(session.supabase, session.userId, session.tenantId, permission) : session;
}
/** Igual que getMemberAccess: membresía activa sin exigir un permiso. */
export async function getMobileMember(request: Request) {
  const session = await mobileSession(request);
  return session.ok ? resolveMembership(session.supabase, session.userId, session.tenantId) : session;
}

export function mobileAccessError(reason: string, forbidden = "Tu usuario no tiene permiso para aprobar solicitudes.") {
  const status = reason === "unauthenticated" ? 401 : reason === "unavailable" ? 503 : reason === "tenant-selection-required" ? 409 : 403;
  const message = reason === "unauthenticated" ? "Tu sesión venció. Inicia sesión otra vez."
    : reason === "unavailable" ? "No se pudo consultar el servidor. Inténtalo otra vez."
    : reason === "tenant-selection-required" ? "Tu usuario pertenece a varias empresas."
    : forbidden;
  return mobileJson({ error: message, reason }, status);
}

/**
 * Si la lista se acortó y la página pedida ya no existe, devuelve la última en vez de un error o una lista vacía.
 * PostgREST responde PGRST103 cuando el rango empieza después del final; las funciones SQL devuelven cero filas.
 */
export async function lastValidPage<T extends { error: { code?: string } | null }>(page: number, size: number, run: (page: number) => PromiseLike<T>, countOf: (result: T) => number | null | undefined) {
  const result = await run(page);
  const missing = result.error?.code === "PGRST103";
  if (page === 1 || (result.error && !missing)) return { result, page };
  const first = missing ? await run(1) : result;
  const last = pageCount(countOf(first), size);
  if (first.error || page <= last) return { result: first, page: first.error ? 1 : page };
  return { result: await run(last), page: last };
}
export const pageCount = (count: number | null | undefined, size: number) => Math.max(1, Math.ceil((count ?? 0) / size));

/** Número de página de la consulta, con los mismos límites que la web. */
export function pageParam(value: string | null) {
  return Math.max(1, Math.min(100_000, Number.parseInt(value ?? "1", 10) || 1));
}
