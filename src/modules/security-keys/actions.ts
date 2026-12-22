"use server";

import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseAdminClient, isUserProvisioningConfigured } from "@/lib/supabase/admin";
import { getMemberAccess } from "@/lib/security/tenant-access";
import { isProtectableAction, securityKeyState, sensitiveActionKeys } from "./catalog";
import { relyingParty } from "./relying-party";

export type SecurityKeyState = { state: string } | null;
type Failure = { ok: false; state: string };

const uuid = z.string().uuid();
const TIMEOUT = 120_000;
const fail = (state: string): Failure => ({ ok: false, state });

async function begin(purpose: "register" | "authorize" | "test", action: string | null) {
  const access = await getMemberAccess();
  if (!access.ok) return fail(access.reason === "unauthenticated" ? "unauthenticated" : "unavailable");
  if (!isUserProvisioningConfigured()) return fail("unavailable");
  const { data, error } = await access.supabase.rpc("begin_security_key_ceremony", { p_tenant_id: access.membership.tenant_id, p_purpose: purpose, p_action: action });
  if (error) return fail(securityKeyState(error) ?? "unavailable");
  const ceremony = data as { id: string; challenge: string };
  const admin = createSupabaseAdminClient();
  const keys = await admin.from("security_key_credentials").select("credential_id,transports,rp_id")
    .eq("tenant_id", access.membership.tenant_id).eq("user_id", access.userId);
  if (keys.error) return fail("unavailable");
  return { ok: true as const, access, ceremony, keys: keys.data };
}

/** El reto debe ser de este usuario y del propósito esperado. El de un solo uso lo garantiza la función SQL al completar. */
async function loadChallenge(ceremonyId: string, userId: string, purposes: string[]) {
  const { data } = await createSupabaseAdminClient().from("security_key_challenges").select("id,tenant_id,challenge")
    .eq("id", ceremonyId).eq("user_id", userId).in("purpose", purposes).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  return data as { id: string; tenant_id: string; challenge: string } | null;
}

const bytes = (challenge: string) => new TextEncoder().encode(challenge);
const expected = (challenge: string) => Buffer.from(challenge).toString("base64url");
const toCredential = (key: { credential_id: string; transports: string[] }) => ({ id: key.credential_id, transports: key.transports as AuthenticatorTransport[] });

export async function beginKeyRegistration(): Promise<Failure | { ok: true; id: string; options: PublicKeyCredentialCreationOptionsJSON }> {
  const started = await begin("register", null);
  if (!started.ok) return started;
  const { access, ceremony, keys } = started;
  const { data: user } = await access.supabase.auth.getUser();
  const { rpId, rpName } = relyingParty();
  const options = await generateRegistrationOptions({
    rpID: rpId, rpName, userID: new TextEncoder().encode(access.userId), userName: user.user?.email ?? "usuario",
    userDisplayName: String(user.user?.user_metadata?.full_name ?? user.user?.email ?? "Usuario"),
    challenge: bytes(ceremony.challenge), timeout: TIMEOUT, attestationType: "none",
    excludeCredentials: keys.filter((key) => key.rp_id === rpId).map(toCredential),
    // Es un segundo paso (ya hubo contraseña): basta tocar la llave, sin PIN. También es lo que mejor funciona por NFC.
    authenticatorSelection: { authenticatorAttachment: "cross-platform", residentKey: "discouraged", userVerification: "discouraged" },
    preferredAuthenticatorType: "securityKey",
  });
  return { ok: true, id: ceremony.id, options };
}

export async function finishKeyRegistration(ceremonyId: string, name: string, response: RegistrationResponseJSON): Promise<Failure | { ok: true }> {
  const access = await getMemberAccess();
  if (!access.ok) return fail("unauthenticated");
  const label = z.string().trim().min(1).max(60).safeParse(name);
  if (!uuid.safeParse(ceremonyId).success || !label.success) return fail("invalid-name");
  const challenge = await loadChallenge(ceremonyId, access.userId, ["register"]);
  if (!challenge) return fail("expired");
  const { rpId, origins } = relyingParty();
  let verified;
  try {
    verified = await verifyRegistrationResponse({ response, expectedChallenge: expected(challenge.challenge), expectedOrigin: origins, expectedRPID: rpId, requireUserVerification: false });
  } catch { return fail("rejected"); }
  if (!verified.verified) return fail("rejected");
  const { credential, credentialDeviceType } = verified.registrationInfo;
  // Una credencial sincronizable (celular, gestor de claves) se puede copiar: no sirve como llave física.
  if (credentialDeviceType !== "singleDevice") return fail("not-physical");
  const { error } = await createSupabaseAdminClient().rpc("complete_security_key_registration", {
    p_challenge_id: challenge.id, p_user_id: access.userId, p_credential_id: credential.id,
    p_public_key: Buffer.from(credential.publicKey).toString("base64url"), p_sign_count: credential.counter,
    p_transports: credential.transports ?? [], p_rp_id: rpId, p_name: label.data,
  });
  if (error) return fail(error.code === "23505" ? "duplicate" : error.message.includes("CHALLENGE_EXPIRED") ? "expired" : "unavailable");
  revalidatePath("/perfil/llaves");
  return { ok: true };
}

/** `action` null = solo probar la llave; no autoriza nada. */
export async function beginKeyAssertion(action: string | null): Promise<Failure | { ok: true; id: string; options: PublicKeyCredentialRequestOptionsJSON }> {
  if (action !== null && !isProtectableAction(action)) return fail("invalid");
  const started = await begin(action === null ? "test" : "authorize", action);
  if (!started.ok) return started;
  const { rpId } = relyingParty();
  if (!started.keys.length) return fail("no-key");
  const usable = started.keys.filter((key) => key.rp_id === rpId);
  if (!usable.length) return fail("other-domain");
  const options = await generateAuthenticationOptions({
    rpID: rpId, challenge: bytes(started.ceremony.challenge), timeout: TIMEOUT, userVerification: "discouraged", allowCredentials: usable.map(toCredential),
  });
  return { ok: true, id: started.ceremony.id, options };
}

export async function finishKeyAssertion(ceremonyId: string, response: AuthenticationResponseJSON): Promise<Failure | { ok: true }> {
  const access = await getMemberAccess();
  if (!access.ok) return fail("unauthenticated");
  if (!uuid.safeParse(ceremonyId).success || typeof response?.id !== "string") return fail("invalid");
  const challenge = await loadChallenge(ceremonyId, access.userId, ["authorize", "test"]);
  if (!challenge) return fail("expired");
  const admin = createSupabaseAdminClient();
  const { data: key } = await admin.from("security_key_credentials").select("id,credential_id,public_key,sign_count,transports,rp_id")
    .eq("tenant_id", challenge.tenant_id).eq("user_id", access.userId).eq("credential_id", response.id).maybeSingle();
  const { rpId, origins } = relyingParty();
  if (!key || key.rp_id !== rpId) return fail("rejected");
  let verified;
  try {
    verified = await verifyAuthenticationResponse({
      response, expectedChallenge: expected(challenge.challenge), expectedOrigin: origins, expectedRPID: rpId, requireUserVerification: false,
      credential: { ...toCredential(key), publicKey: new Uint8Array(Buffer.from(key.public_key, "base64url")), counter: Number(key.sign_count) },
    });
  } catch { return fail("rejected"); }
  if (!verified.verified) return fail("rejected");
  const { error } = await admin.rpc("complete_security_key_assertion", {
    p_challenge_id: challenge.id, p_user_id: access.userId, p_credential: key.id, p_sign_count: verified.authenticationInfo.newCounter,
  });
  if (error) return fail(error.message.includes("CHALLENGE_EXPIRED") ? "expired" : "unavailable");
  return { ok: true };
}

export async function saveSecurityKeyPolicy(_previous: SecurityKeyState, formData: FormData): Promise<SecurityKeyState> {
  const access = await getMemberAccess();
  if (!access.ok) { if (access.reason === "unauthenticated") redirect("/login"); return { state: "unavailable" }; }
  const actions = formData.getAll("actions").map(String).filter((action) => sensitiveActionKeys.includes(action));
  const enforced = formData.get("enforced") === "on";
  if (enforced && !actions.length) return { state: "no-actions" };
  const { error } = await access.supabase.rpc("save_security_key_policy", { p_tenant_id: access.membership.tenant_id, p_enforced: enforced, p_actions: actions });
  if (error) return { state: securityKeyState(error) ?? (error.message.includes("FORBIDDEN") ? "forbidden" : "save-error") };
  revalidatePath("/perfil/llaves");
  redirect(`/perfil/llaves?estado=${enforced ? "activada" : "guardada"}`);
}

export async function removeSecurityKey(_previous: SecurityKeyState, formData: FormData): Promise<SecurityKeyState> {
  const access = await getMemberAccess();
  if (!access.ok) { if (access.reason === "unauthenticated") redirect("/login"); return { state: "unavailable" }; }
  const id = uuid.safeParse(formData.get("keyId"));
  if (!id.success) return { state: "invalid" };
  const { error } = await access.supabase.rpc("remove_security_key", { p_tenant_id: access.membership.tenant_id, p_key_id: id.data });
  if (error) return { state: securityKeyState(error) ?? (error.message.includes("LAST_ADMIN_KEY") ? "last-admin-key" : "save-error") };
  revalidatePath("/perfil/llaves");
  redirect("/perfil/llaves?estado=eliminada");
}
