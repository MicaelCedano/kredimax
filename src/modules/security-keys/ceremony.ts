import { beginKeyAssertion, beginKeyRegistration, finishKeyAssertion, finishKeyRegistration } from "./actions";

export const ceremonyMessages: Record<string, string> = {
  "no-key": "Tu usuario no tiene una llave de seguridad registrada. Pide a un administrador que te ayude a registrarla.",
  "other-domain": "Tu llave se registró en otra dirección web. Hay que registrarla de nuevo en esta.",
  "wrong-site": "Las llaves solo funcionan en la dirección oficial, kredimax.com.do. Entra por ahí e inténtalo de nuevo.",
  unsupported: "Este navegador no admite llaves de seguridad. Usa Chrome, Edge o Safari actualizado.",
  cancelled: "No se leyó la llave. Conéctala o acércala al teléfono, tócala cuando parpadee e inténtalo otra vez.",
  duplicate: "Esta llave ya está registrada.",
  "not-physical": "Eso es una clave guardada en un celular o gestor de contraseñas. Usa una llave física, como la YubiKey.",
  rejected: "No se pudo verificar esa llave. Usa una de las que tienes registradas.",
  expired: "Pasó demasiado tiempo. Inténtalo de nuevo.",
  unauthenticated: "Tu sesión venció. Inicia sesión otra vez.",
  "invalid-name": "Ponle un nombre a la llave (hasta 60 caracteres).",
};
export const ceremonyMessage = (state: string) => ceremonyMessages[state] ?? "No se pudo completar con la llave. Inténtalo de nuevo.";

/** "ok" o el código del problema. */
export type CeremonyResult = string;

function browserFailure(error: unknown): CeremonyResult {
  const name = error instanceof Error ? error.name : "";
  if (name === "SecurityError") return "wrong-site";
  if (name === "InvalidStateError") return "duplicate";
  return name === "NotAllowedError" || name === "AbortError" ? "cancelled" : "failed";
}

async function run<O, R>(
  begin: () => Promise<{ ok: false; state: string } | { ok: true; id: string; options: O }>,
  touch: (options: O) => Promise<R>, finish: (id: string, response: R) => Promise<{ ok: true } | { ok: false; state: string }>,
): Promise<CeremonyResult> {
  if (typeof window.PublicKeyCredential !== "function") return "unsupported";
  try {
    const started = await begin();
    if (!started.ok) return started.state;
    let response: R;
    try { response = await touch(started.options); } catch (error) { return browserFailure(error); }
    const finished = await finish(started.id, response);
    return finished.ok ? "ok" : finished.state;
  } catch { return "failed"; }
}

export const registerKey = (name: string) => run(beginKeyRegistration,
  async (optionsJSON) => (await import("@simplewebauthn/browser")).startRegistration({ optionsJSON }),
  (id, response) => finishKeyRegistration(id, name, response));

/** action null = solo probar la llave. */
export const assertKey = (action: string | null) => run(() => beginKeyAssertion(action),
  async (optionsJSON) => (await import("@simplewebauthn/browser")).startAuthentication({ optionsJSON }), finishKeyAssertion);
