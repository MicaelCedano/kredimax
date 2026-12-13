import { History, Lock, TrendingUp } from "lucide-react";
import { PreservedActionForm } from "@/components/forms/preserved-action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { formatDop } from "@/lib/format-money";
import { assignCustomerLevel } from "./actions";
import type { LevelProfile, LevelRow } from "./data.server";
import { LevelBadge, LevelProgress } from "./level-badge";
import { LEVEL_MESSAGES } from "./level-forms";

const KIND_LABELS: Record<string, string> = { initial: "Nivel inicial", promotion: "Ascenso", demotion: "Descenso", manual: "Asignación manual", automatic_mode: "Evaluación automática" };
const dateFormat = new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "America/Santo_Domingo" });

export function CustomerLevelPanel({ customerId, profile, levels, canAssign, saved }: {
  customerId: string; profile: LevelProfile; levels: LevelRow[]; canAssign: boolean; saved: boolean;
}) {
  if (!profile.programEnabled || !profile.terms?.programEnabled) return null;
  const t = profile.terms;
  const used = Number(t.creditLimit) > 0 ? Math.min(100, (Number(t.usedCredit) / Number(t.creditLimit)) * 100) : 100;
  const next = profile.next;
  return <section className="km-panel mb-6 p-5 sm:p-6" aria-labelledby="level-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3"><h2 id="level-heading" className="text-base font-semibold text-ink">Nivel del cliente</h2><LevelBadge name={t.level.name} color={t.level.color} icon={t.level.icon} size="lg"/>{profile.manual && <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-1 text-[11px] font-semibold text-muted"><Lock size={11}/>Asignado manualmente</span>}</div>
    </div>
    {saved && <p role="status" className="mt-3 rounded-lg border border-positive-line bg-positive-soft px-4 py-2.5 text-sm text-positive">El nivel del cliente quedó actualizado y registrado en el historial.</p>}
    <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <div><dt className="text-xs text-muted">Inicial mínimo</dt><dd className="mt-0.5 text-lg font-bold text-ink">{Number(t.minDownPaymentPercent)}%</dd></div>
      <div><dt className="text-xs text-muted">Línea de crédito aprobada</dt><dd className="mt-0.5 text-lg font-bold text-ink">{formatDop(t.creditLimit)}</dd></div>
      <div><dt className="text-xs text-muted">Crédito usado</dt><dd className="mt-0.5 text-lg font-bold text-ink">{formatDop(t.usedCredit)}</dd></div>
      <div><dt className="text-xs text-muted">Crédito disponible</dt><dd className="mt-0.5 text-lg font-bold text-positive">{formatDop(t.availableCredit)}</dd></div>
    </dl>
    <div className="mt-3"><LevelProgress percent={used} color={t.level.color} label="Crédito utilizado"/><p className="mt-1 text-[11px] text-muted">Plazos autorizados: {t.allowedTerms.length ? t.allowedTerms.map((term) => `${term} meses`).join(", ") : "ninguno"}. Con un inicial mayor al mínimo el cliente puede financiar un equipo más caro que su crédito disponible.</p></div>
    {t.perks.length > 0 && <div className="mt-4"><p className="text-xs font-semibold text-secondary">Beneficios</p><ul className="mt-1.5 flex flex-wrap gap-2">{t.perks.map((perk) => <li key={perk} className="rounded-full border border-line bg-subtle px-3 py-1 text-xs text-secondary">{perk}</li>)}</ul></div>}

    <div className="mt-5 rounded-xl border border-line bg-subtle/50 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink"><TrendingUp size={16} className="text-accent" aria-hidden/>Progreso al siguiente nivel{next && <LevelBadge name={next.level.name} color={next.level.color} icon={next.level.icon} size="sm"/>}</div>
      {next ? <div className="mt-3">
        <LevelProgress percent={next.progressPercent} color={next.level.color}/>
        <p className="mt-1.5 text-xs text-muted">{Math.round(next.progressPercent)}% · {next.level.name} pide {next.requiredCompletedLoans} financiamiento(s) completado(s) y {Number(next.requiredOnTimePercent)}% de pagos puntuales; inicial mínimo {Number(next.minDownPaymentPercent)}% y crédito hasta {formatDop(next.creditLimit)}.</p>
        {next.pending.length > 0 ? <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-secondary">{next.pending.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="mt-2 text-xs font-semibold text-positive">Cumple todos los requisitos.{profile.manual ? " Como el nivel es manual, no sube solo." : !profile.autoPromote ? " La promoción automática está desactivada." : " Subirá en la próxima evaluación."}</p>}
      </div> : <p className="mt-2 text-xs text-muted">Este es el nivel más alto del programa.</p>}
      {profile.metrics && <p className="mt-3 text-[11px] text-muted">Completados: {profile.metrics.completedLoans} · Pagos puntuales: {profile.metrics.onTimePercent === null ? "sin historial" : `${Number(profile.metrics.onTimePercent)}%`} · Cuotas vencidas: {profile.metrics.overdueInstallments}</p>}
    </div>

    {canAssign && <PreservedActionForm action={assignCustomerLevel} className="mt-5 grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end" messages={{ ...LEVEL_MESSAGES, "reason-required": "Escribe el motivo del cambio (mínimo 3 letras).", "customer-not-found": "No se encontró al cliente." }}>
      <input type="hidden" name="customerId" value={customerId}/>
      <label className="block text-xs font-semibold text-secondary">Asignar nivel<select name="levelId" defaultValue={profile.manual ? t.level.id : ""} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"><option value="">Automático (según su historial)</option>{levels.filter((level) => level.active).map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}</select></label>
      <label className="block text-xs font-semibold text-secondary">Motivo (queda en el historial)<input required name="reason" minLength={3} maxLength={300} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
      <SubmitButton className="km-primary inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Aplicar</SubmitButton>
    </PreservedActionForm>}

    <details className="mt-5"><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink"><History size={15} aria-hidden/>Historial de niveles ({profile.history?.length ?? 0})</summary>
      <ol className="mt-3 space-y-3 border-l border-line pl-4">{(profile.history ?? []).map((item, index) => <li key={`${item.at}-${index}`} className="text-xs">
        <p className="font-semibold text-ink">{KIND_LABELS[item.kind] ?? item.kind}{item.from && item.from !== item.to ? `: ${item.from} → ${item.to}` : `: ${item.to}`}</p>
        <p className="text-muted">{dateFormat.format(new Date(item.at))} · {item.by}</p><p className="text-secondary">{item.reason}</p>
      </li>)}</ol>
    </details>
  </section>;
}
