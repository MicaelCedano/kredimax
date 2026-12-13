import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Medal } from "lucide-react";
import { formatDop } from "@/lib/format-money";
import type { LevelStats } from "./data.server";
import { LevelBadge, LevelProgress } from "./level-badge";

const KIND: Record<string, string> = { promotion: "subió", demotion: "bajó", manual: "cambio manual" };

export function LevelStatsPanel({ stats }: { stats: LevelStats }) {
  if (!stats.enabled || !stats.levels?.length) return null;
  const total = stats.levels.reduce((sum, level) => sum + level.customers, 0) || 1;
  return <section className="km-panel mb-5 p-5" aria-labelledby="level-stats-title">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2"><Medal size={18} className="text-accent" aria-hidden/><h2 id="level-stats-title" className="text-[15px] font-bold">Niveles de clientes</h2></div>
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1"><ArrowUpRight size={14} className="text-positive" aria-hidden/><b className="text-ink">{stats.promotions30 ?? 0}</b> ascensos (30 días)</span>
        <span className="inline-flex items-center gap-1"><ArrowDownRight size={14} className="text-danger" aria-hidden/><b className="text-ink">{stats.demotions30 ?? 0}</b> descensos (30 días)</span>
        <span><b className="text-ink">{stats.completedLoans ?? 0}</b> financiamientos completados</span>
      </div>
    </div>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {stats.levels.map((level) => <div key={level.id} className={`rounded-xl border border-line p-4 ${level.active ? "" : "opacity-60"}`}>
        <div className="flex items-center justify-between gap-2"><LevelBadge name={level.name} color={level.color} icon={level.icon} size="sm"/><b className="km-amount text-lg">{level.customers.toLocaleString("es-DO")}</b></div>
        <div className="mt-2"><LevelProgress percent={(level.customers / total) * 100} color={level.color} label={`Clientes en ${level.name}`}/></div>
        <dl className="mt-3 space-y-1 text-[11px]">
          <div className="flex justify-between gap-2"><dt className="text-muted">Capital financiado</dt><dd className="km-amount font-semibold text-ink">{formatDop(level.financedCapital)}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Mora (clientes)</dt><dd className={`font-semibold ${level.overdueCustomers ? "text-danger" : "text-ink"}`}>{level.overdueCustomers} · {Number(level.delinquencyRate)}%</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Pagos puntuales</dt><dd className="font-semibold text-ink">{level.onTimePercent === null ? "sin datos" : `${Number(level.onTimePercent)}%`}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Completados / activos</dt><dd className="font-semibold text-ink">{level.completedLoans} / {level.activeLoans}</dd></div>
        </dl>
      </div>)}
    </div>
    {stats.recent && stats.recent.length > 0 && <ul className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs text-secondary">{stats.recent.map((item, index) => <li key={`${item.at}-${index}`}><b className="text-ink">{item.customer}</b> {KIND[item.kind] ?? item.kind}: {item.from ? `${item.from} → ` : ""}{item.to}</li>)}</ul>}
    <Link href="/configuracion/niveles" className="mt-3 inline-block text-xs font-semibold text-accent">Configurar niveles</Link>
  </section>;
}
