import "server-only";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  LOCK_MINUTES, MAX_FAILED_ATTEMPTS, SESSION_DAYS, hashPassword, hashToken, initialPassword,
  newSessionToken, normalizeCedula, validateNewPassword, verifyPassword,
} from "./credentials";

export const PORTAL_COOKIE = "kmx_cliente";

export type PortalSession = { customerId: string; tenantId: string; fullName: string; cedula: string; mustChange: boolean };
export type PortalLoginResult =
  | { ok: true; mustChange: boolean; token: string }
  | { ok: false; reason: "invalid" | "locked" | "unavailable"; minutes?: number };

// Para que una cédula inexistente tarde lo mismo que una clave equivocada.
const dummyHash = hashPassword("kredimax-dummy");

/** `useCookie: false` es para la app Android: recibe el token en la respuesta en vez de una cookie. */
export async function portalLogin(cedulaInput: string, password: string, useCookie = true): Promise<PortalLoginResult> {
  const cedula = normalizeCedula(cedulaInput);
  if (!cedula || !password || password.length > 128) { verifyPassword("x", dummyHash); return { ok: false, reason: "invalid" }; }
  let admin;
  try { admin = createSupabaseAdminClient(); } catch { return { ok: false, reason: "unavailable" }; }

  const found = await admin.rpc("portal_customers_by_identity", { p_digits: cedula });
  if (found.error) return { ok: false, reason: "unavailable" };
  const customer = (found.data as { id: string; tenant_id: string; full_name: string }[] | null)?.[0];
  if (!customer) { verifyPassword("x", dummyHash); return { ok: false, reason: "invalid" }; }

  // La cuenta se crea la primera vez que el cliente intenta entrar, con la clave inicial.
  await admin.from("customer_portal_accounts").upsert(
    { customer_id: customer.id, tenant_id: customer.tenant_id, password_hash: hashPassword(initialPassword(cedula)), must_change: true },
    { onConflict: "customer_id", ignoreDuplicates: true },
  );
  const { data: account, error } = await admin.from("customer_portal_accounts")
    .select("password_hash,must_change,failed_attempts,locked_until").eq("customer_id", customer.id).maybeSingle();
  if (error || !account) return { ok: false, reason: "unavailable" };

  const now = Date.now();
  if (account.locked_until && new Date(account.locked_until).getTime() > now) {
    return { ok: false, reason: "locked", minutes: Math.max(1, Math.ceil((new Date(account.locked_until).getTime() - now) / 60000)) };
  }
  if (!verifyPassword(password, account.password_hash)) {
    const attempts = account.failed_attempts + 1;
    const lock = attempts >= MAX_FAILED_ATTEMPTS;
    // Actualización condicionada al contador leído: si otro intento llegó primero, se cuenta sobre el valor nuevo.
    for (let retry = 0; retry < 3; retry += 1) {
      let current = account.failed_attempts;
      if (retry > 0) {
        const { data: fresh } = await admin.from("customer_portal_accounts").select("failed_attempts,locked_until").eq("customer_id", customer.id).maybeSingle();
        // Si otro intento ya bloqueó la cuenta, se respeta ese bloqueo.
        if (!fresh || (fresh.locked_until && new Date(fresh.locked_until).getTime() > now)) break;
        current = fresh.failed_attempts;
      }
      const nextAttempts = current + 1;
      const nextLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
      const { data: updated } = await admin.from("customer_portal_accounts").update({
        failed_attempts: nextLock ? 0 : nextAttempts,
        locked_until: nextLock ? new Date(now + LOCK_MINUTES * 60000).toISOString() : null,
        updated_at: new Date().toISOString(),
      }).eq("customer_id", customer.id).eq("failed_attempts", current)
        // Un bloqueo vencido no impide contar; uno activo no se toca.
        .or(`locked_until.is.null,locked_until.lt.${new Date(now).toISOString()}`).select("customer_id");
      if (updated?.length) break;
    }
    return lock ? { ok: false, reason: "locked", minutes: LOCK_MINUTES } : { ok: false, reason: "invalid" };
  }

  await admin.from("customer_portal_accounts").update({
    failed_attempts: 0, locked_until: null, last_login_at: new Date().toISOString(),
  }).eq("customer_id", customer.id);
  const token = await startSession(customer.id, useCookie);
  return { ok: true, mustChange: account.must_change, token };
}

async function startSession(customerId: string, useCookie: boolean) {
  const admin = createSupabaseAdminClient();
  const { token, hash } = newSessionToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
  await admin.from("customer_portal_sessions").delete().lt("expires_at", new Date().toISOString());
  const { error } = await admin.from("customer_portal_sessions").insert({ token_hash: hash, customer_id: customerId, expires_at: expires.toISOString() });
  if (error) throw new Error("No se pudo crear la sesión.");
  if (useCookie) {
    (await cookies()).set(PORTAL_COOKIE, token, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires,
    });
  }
  return token;
}

export async function getPortalSession(): Promise<PortalSession | null> {
  return getPortalSessionByToken((await cookies()).get(PORTAL_COOKIE)?.value);
}

export async function getPortalSessionByToken(token: string | undefined | null): Promise<PortalSession | null> {
  if (!token) return null;
  let admin;
  try { admin = createSupabaseAdminClient(); } catch { return null; }
  const { data: session } = await admin.from("customer_portal_sessions")
    .select("customer_id,expires_at").eq("token_hash", hashToken(token)).maybeSingle();
  if (!session || new Date(session.expires_at).getTime() <= Date.now()) return null;
  const [{ data: customer }, { data: account }] = await Promise.all([
    admin.from("customers").select("id,tenant_id,full_name,identity_number").eq("id", session.customer_id).maybeSingle(),
    admin.from("customer_portal_accounts").select("must_change").eq("customer_id", session.customer_id).maybeSingle(),
  ]);
  if (!customer || !account) return null;
  return {
    customerId: customer.id, tenantId: customer.tenant_id, fullName: customer.full_name,
    cedula: (customer.identity_number ?? "").replace(/\D/g, ""), mustChange: account.must_change,
  };
}

/**
 * La app del cliente sigue abierta mientras se use: cada consulta deja la sesión con SESSION_DAYS días por delante.
 * Sin esto, a los 14 días de entrar el teléfono ya no podría consultar las cuotas y dejaría de recordarlas.
 * Una sesión vencida no revive, y solo se escribe una vez al día. Si falla, la sesión vale lo que le quedaba.
 */
export async function renewPortalSession(token: string, now = Date.now()) {
  const expires = now + SESSION_DAYS * 86400000;
  try {
    await createSupabaseAdminClient().from("customer_portal_sessions")
      .update({ expires_at: new Date(expires).toISOString() }).eq("token_hash", hashToken(token))
      .gt("expires_at", new Date(now).toISOString()).lt("expires_at", new Date(expires - 86400000).toISOString());
  } catch { /* se intenta otra vez en la próxima consulta */ }
}

export async function portalLogout(tokenOverride?: string) {
  const jar = tokenOverride ? null : await cookies();
  const token = tokenOverride ?? jar?.get(PORTAL_COOKIE)?.value;
  if (token) {
    try { await createSupabaseAdminClient().from("customer_portal_sessions").delete().eq("token_hash", hashToken(token)); } catch { /* la cookie se borra igual */ }
  }
  jar?.delete(PORTAL_COOKIE);
}

export async function portalChangePassword(session: PortalSession, current: string, next: string, tokenOverride?: string): Promise<string | null> {
  const problem = validateNewPassword(next, session.cedula);
  if (problem) return problem;
  const admin = createSupabaseAdminClient();
  const { data: account } = await admin.from("customer_portal_accounts").select("password_hash").eq("customer_id", session.customerId).maybeSingle();
  if (!account || !verifyPassword(current, account.password_hash)) return "La clave actual no es correcta.";
  const { error } = await admin.from("customer_portal_accounts").update({
    password_hash: hashPassword(next), must_change: false, updated_at: new Date().toISOString(),
  }).eq("customer_id", session.customerId);
  if (error) return "No se pudo guardar la clave. Inténtalo otra vez.";
  // Cierra las demás sesiones del cliente y deja solo la actual.
  const token = tokenOverride ?? (await cookies()).get(PORTAL_COOKIE)?.value;
  await admin.from("customer_portal_sessions").delete().eq("customer_id", session.customerId).neq("token_hash", token ? hashToken(token) : "");
  return null;
}
