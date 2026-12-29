import { formatDopCents } from "@/lib/format-money";
import { CASH_METHODS, CASH_METHOD_LABELS, summarizeCashRows } from "@/modules/cash/summary";
import type { CashRow } from "@/modules/cash/types";

export function CashDaySummary({ rows }: { rows: CashRow[] }) {
  const summary = summarizeCashRows(rows);
  return <section className="cash-overview" aria-label="Resumen del cuadre">
    <div className="cash-total-panel km-panel">
      <div className="cash-total-top">
        <div className="cash-total-main"><h2>Total cobrado en el día</h2><p className="cash-grand-total km-amount">{formatDopCents(summary.total)}</p></div>
        <dl className="cash-type-totals"><div><dt>Iniciales</dt><dd className="km-amount text-positive">{formatDopCents(summary.downPayments)}</dd></div><div><dt>Cuotas</dt><dd className="km-amount text-accent">{formatDopCents(summary.installments)}</dd></div></dl>
      </div>
      <dl className="cash-overview-methods">{CASH_METHODS.map(method => <div key={method}><dt>{CASH_METHOD_LABELS[method]}</dt><dd className="km-amount">{formatDopCents(summary.byMethod[method])}</dd></div>)}</dl>
    </div>
    <div className="cash-progress-panel km-panel">
      <h2>Avance del día</h2><p className="cash-progress-total">{summary.complete} de {summary.count} {summary.count === 1 ? "caja" : "cajas"}</p>
      <p className="cash-progress-caption">{summary.count ? "con su cuadre al día" : "Sin cajas para esta selección"}</p>
      <div className="cash-progress-line"><div className="cash-progress-track" role="progressbar" aria-label="Cuadres al día" aria-valuenow={summary.progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${summary.progress}%` }}/></div><span>{summary.progress}%</span></div>
      <div className="cash-progress-counts"><p><b className="text-accent">{summary.pending}</b><span>por cuadrar</span></p><p><b className={summary.differenceCount ? "text-danger" : "text-secondary"}>{summary.differenceCount}</b><span>con diferencia</span></p></div>
      <p className="cash-progress-note">{!summary.savedCount ? "Cada empleado hace un solo cuadre por día." : summary.pending ? "Todavía hay cajas por cuadrar o actualizar." : summary.differenceCount ? "Revisa las diferencias por método." : "Todos los importes coinciden."}</p>
      {summary.savedCount > 0 && <dl className="cash-saved-totals"><div><dt>Entregado y verificado</dt><dd className="km-amount">{formatDopCents(summary.declared)}</dd></div><div><dt>Diferencia en cuadres guardados</dt><dd className="km-amount">{formatDopCents(summary.difference)}</dd></div></dl>}
    </div>
  </section>;
}
