import { SECURITY_KEY_CANCELLED, actionFromState } from "./catalog";

type Listener = (action: string) => Promise<boolean>;
let host: Listener | null = null;

/** Lo registra <SecurityKeyHost/>, montado una sola vez en el layout raíz. */
export function registerSecurityKeyHost(listener: Listener) {
  host = listener;
  return () => { if (host === listener) host = null; };
}

export const confirmWithSecurityKey = (action: string) => host ? host(action) : Promise.resolve(false);

/**
 * Envuelve una acción del servidor: si responde que falta la llave, la pide y repite el mismo envío
 * (incluidos los archivos). Con la exigencia apagada no agrega ninguna consulta.
 */
export function withSecurityKey<S>(
  action: (previous: S, formData: FormData) => Promise<S>,
  stateOf: (result: S) => string | undefined | null = (result) => (result as { state?: string } | null)?.state,
  cancelled: S = { state: SECURITY_KEY_CANCELLED } as S,
) {
  return async (previous: S, formData: FormData): Promise<S> => {
    const result = await action(previous, formData);
    const required = actionFromState(stateOf(result));
    if (!required) return result;
    if (!await confirmWithSecurityKey(required)) return cancelled;
    const retried = await action(previous, formData);
    return actionFromState(stateOf(retried)) ? cancelled : retried;
  };
}
