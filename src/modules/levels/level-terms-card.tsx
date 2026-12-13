import { AlertTriangle } from "lucide-react";
import { formatDop } from "@/lib/format-money";
import { LevelBadge, LevelProgress } from "./level-badge";
import type { LevelTerms } from "./terms";

/** Resumen del nivel del cliente en la solicitud: inicial mínimo, crédito disponible y plazos. */
export function LevelTermsCard({ terms, effectiveMinPercent, blocked, loading }: {
  terms: Extract<LevelTerms, { programEnabled: true }>; effectiveMinPercent: string; blocked: boolean; loading: boolean;
}) {
  const limit = Number(terms.creditLimit);
  const usedShare = limit > 0 ? Math.min(100, (Number(terms.usedCredit) / limit) * 100) : 100;
  const raised = Number(effectiveMinPercent) > Number(terms.minDownPaymentPercent);
  return <div aria-busy={loading} className={`rounded-xl border p-4 sm:col-span-2 ${blocked ? "border-danger-line bg-danger-soft" : "border-line bg-subtle/50"}`}>
    <div className="flex flex-wrap items-center gap-3"><LevelBadge name={terms.level.name} color={terms.level.color} icon={terms.level.icon}/><span className="text-xs text-secondary">Inicial mínimo del nivel: <b className="text-ink">{Number(terms.minDownPaymentPercent)}%</b>{raised && <> · para esta venta: <b className="text-ink">{Number(effectiveMinPercent)}%</b></>}</span></div>
    <div className="mt-3"><LevelProgress percent={usedShare} color={terms.level.color} label="Crédito utilizado"/><p className="mt-1 text-xs text-secondary">Línea {formatDop(terms.creditLimit)} · usado {formatDop(terms.usedCredit)} · <b className="text-ink">disponible {formatDop(terms.availableCredit)}</b></p></div>
    {raised && !blocked && <p className="mt-2 text-xs leading-5 text-secondary">El precio supera el crédito disponible, por eso el inicial mínimo sube. Un inicial mayor siempre está permitido.</p>}
    {blocked && <p role="alert" className="mt-2 flex items-start gap-2 text-xs font-semibold leading-5 text-danger"><AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden/>Este cliente no tiene crédito disponible para esta venta. Pídele que termine de pagar financiamientos activos o asigna un nivel mayor desde su perfil.</p>}
  </div>;
}
