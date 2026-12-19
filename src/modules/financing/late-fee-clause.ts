export type LateFeePolicy = { late_fee_enabled: boolean; late_fee_percent: string | number; late_fee_grace_days: number; late_fee_model: string };

export const LATE_FEE_CLAUSE_TOKEN = "[[CLAUSULA_MORA]]";

const trim = (value: number) => String(Number(value.toFixed(2)));

// Texto de la cláusula 7.2 según la política de mora vigente; sin política activa, sin cargo.
export function lateFeeClause(policy: LateFeePolicy | null | undefined): string {
  const percent = Number(policy?.late_fee_percent ?? 0);
  const grace = Number(policy?.late_fee_grace_days ?? 0);
  if (!policy?.late_fee_enabled || !(percent > 0)) {
    return "7.2. LA COMPAÑÍA no cobrará cargo por mora sobre las cuotas vencidas; el incumplimiento se gestionará mediante el aviso y las medidas de la cláusula 21.";
  }
  const graceText = grace > 0 ? `Transcurridos ${grace} días calendario de gracia desde el vencimiento de una cuota impagada` : "Desde el vencimiento de una cuota impagada";
  const tail = "Los pagos se aplican primero a la mora vencida y luego a las cuotas. La mora cobrada o perdonada constará en la factura o recibo, y el incumplimiento también podrá gestionarse mediante el aviso y las medidas de la cláusula 21.";
  if (policy.late_fee_model === "daily_per_financed") {
    const per10k = trim(percent * 100);
    return `7.2. Cargo por mora. ${graceText}, LA COMPAÑÍA cobrará por cada día de atraso un cargo equivalente al ${trim(percent)}% del capital financiado (RD$${per10k} por cada RD$10,000 financiados, calculado proporcionalmente). La mora es una sola por préstamo: cada día cuenta una vez mientras exista al menos una cuota vencida e impaga, aunque haya varias cuotas vencidas, y se va acumulando hasta que se pague. ${tail}`;
  }
  return `7.2. Cargo por mora. ${graceText}, LA COMPAÑÍA cobrará un único cargo equivalente al ${trim(percent)}% del saldo impago de la cuota vencida. ${tail}`;
}
