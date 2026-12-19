"use server";

import { redirect } from "next/navigation";
import { getPortalSession, portalChangePassword, portalLogin, portalLogout } from "@/lib/portal/auth.server";

export type PortalFormState = { error: string } | null;

export async function portalSignIn(_prev: PortalFormState, formData: FormData): Promise<PortalFormState> {
  const result = await portalLogin(String(formData.get("cedula") ?? ""), String(formData.get("password") ?? ""));
  if (!result.ok) {
    if (result.reason === "locked") return { error: `Demasiados intentos. Espera ${result.minutes} minutos e inténtalo otra vez.` };
    if (result.reason === "unavailable") return { error: "No se pudo conectar. Inténtalo en unos minutos." };
    return { error: "Cédula o clave incorrecta." };
  }
  redirect(result.mustChange ? "/cliente/clave" : "/cliente");
}

export async function portalSetPassword(_prev: PortalFormState, formData: FormData): Promise<PortalFormState> {
  const session = await getPortalSession();
  if (!session) redirect("/cliente/entrar");
  const next = String(formData.get("next") ?? "");
  if (next !== String(formData.get("confirm") ?? "")) return { error: "Las claves nuevas no coinciden." };
  const error = await portalChangePassword(session, String(formData.get("current") ?? ""), next);
  if (error) return { error };
  redirect("/cliente");
}

export async function portalSignOut() {
  await portalLogout();
  redirect("/cliente/entrar");
}
