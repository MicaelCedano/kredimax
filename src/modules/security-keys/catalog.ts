/**
 * Acciones que pueden pedir la llave de seguridad. Para agregar una: súmala aquí, a la restricción
 * `security_key_policies_actions_known` y a un trigger (o a `authorize_sensitive_action`) en SQL.
 */
export const SENSITIVE_ACTIONS = [
  { key: "applications.approve", label: "Aprobar solicitudes", detail: "Rechazar o pedir documentos no la pide.", recommended: true },
  { key: "payments.reverse", label: "Revertir (anular) pagos", detail: "Registrar un cobro normal no la pide.", recommended: true },
  { key: "payments.settle", label: "Saldar deudas completas", detail: "Solo el botón «Saldar deuda completa».", recommended: true },
  { key: "settings.financing", label: "Cambiar tasas, mora y políticas de crédito", detail: "Los tres formularios financieros de Configuración.", recommended: true },
  { key: "users.manage", label: "Crear o eliminar usuarios y cambiar permisos", detail: "Incluye suspender y reactivar.", recommended: true },
  { key: "records.delete", label: "Borrar clientes o contratos", detail: "Hoy la aplicación no permite borrarlos; queda protegido por si se agrega.", recommended: true },
  { key: "late_fees.waive", label: "Perdonar mora", detail: "Opcional.", recommended: false },
  { key: "settings.levels", label: "Cambiar el programa de niveles", detail: "Opcional. Inicial mínimo, límites y reglas de ascenso.", recommended: false },
] as const;

/** Administrar las propias llaves y la exigencia: siempre protegido mientras la exigencia esté activa. */
export const MANAGE_KEYS_ACTION = "security.manage";
/** Prórroga de caja fuera de horario: pide la llave siempre, aunque la exigencia esté apagada. */
export const EXTEND_CASH_ACTION = "cash.extend";

const labels: Record<string, string> = {
  ...Object.fromEntries(SENSITIVE_ACTIONS.map(({ key, label }) => [key, label])),
  [MANAGE_KEYS_ACTION]: "Administrar llaves de seguridad",
  [EXTEND_CASH_ACTION]: "Dar una prórroga de caja",
};

export const sensitiveActionKeys: string[] = SENSITIVE_ACTIONS.map(({ key }) => key);
export const recommendedActionKeys: string[] = SENSITIVE_ACTIONS.filter(({ recommended }) => recommended).map(({ key }) => key);
export const isProtectableAction = (action: string) => Object.hasOwn(labels, action);
export const sensitiveActionLabel = (action: string) => labels[action] ?? "Acción protegida";

const REQUIRED = /SECURITY_KEY_REQUIRED:([a-z_]+\.[a-z_]+)/;
const STATE_PREFIX = "security-key-required:";
export const SECURITY_KEY_CANCELLED = "security-key-cancelled";
export const LAST_ADMIN_KEY_MESSAGE = "Es el único administrador con llave de seguridad y la exigencia está activa. Registra antes la llave de otro administrador o apaga la exigencia.";
export const SECURITY_KEY_CANCELLED_MESSAGE = "No se confirmó con la llave de seguridad, así que no se hizo ningún cambio.";

/** Estado para el formulario si la base rechazó la acción por falta de llave; null si el error es otro. */
export function securityKeyState(error: { message?: string } | null | undefined) {
  const action = error?.message?.match(REQUIRED)?.[1];
  return action ? securityKeyRequired(action) : null;
}

export const securityKeyRequired = (action: string) => `${STATE_PREFIX}${action}`;

export function actionFromState(state: string | undefined | null) {
  return state?.startsWith(STATE_PREFIX) ? state.slice(STATE_PREFIX.length) : null;
}
