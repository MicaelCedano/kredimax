import { createClient } from "@supabase/supabase-js";

// Cambio de la contraseña propia. Compartido por la web (/perfil) y la app (/api/movil/perfil).
export function passwordProblem(current: string, password: string, confirmation: string) {
  if (!current || current.length > 256 || password.length < 12 || password.length > 256 || password !== confirmation) return "invalid-password" as const;
  return current === password ? "same-password" as const : null;
}

/** Comprueba la contraseña actual en una sesión aparte y guarda la nueva. */
export async function replacePassword(user: { id: string; email: string }, current: string, password: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return "unavailable" as const;
  const verifier = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const verified = await verifier.auth.signInWithPassword({ email: user.email, password: current });
    if (verified.error) return verified.error.status && verified.error.status >= 500 ? "unavailable" as const : "current-password-invalid" as const;
    if (verified.data.user?.id !== user.id) return "current-password-invalid" as const;
    const updated = await verifier.auth.updateUser({ password, current_password: current });
    return updated.error ? "password-save-error" as const : "updated" as const;
  } finally {
    // This short-lived verification session never replaces the caller's session.
    await verifier.auth.signOut({ scope: "local" });
  }
}
