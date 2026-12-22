/**
 * Dominio al que quedan ligadas las llaves. Al mudar el servidor las llaves siguen sirviendo si el
 * dominio es el mismo; si cambia, hay que ajustar SECURITY_KEY_RP_ID y registrar las llaves de nuevo.
 */
export function relyingParty(env: Record<string, string | undefined> = process.env) {
  const rpId = env.SECURITY_KEY_RP_ID?.trim() || "kredimax.com.do";
  const configured = env.SECURITY_KEY_ORIGINS?.split(",").map((origin) => origin.trim()).filter(Boolean);
  return { rpId, rpName: "KrediMax", origins: configured?.length ? configured : [`https://${rpId}`, `https://www.${rpId}`] };
}
