"use client";

import { useState } from "react";
import { DEFAULT_CASH_HOURS, WEEKDAYS, type CashDay } from "./hours";

type Row = { day: number; works: boolean; opens: string; closes: string };

/** Días y horas en que la caja del empleado está abierta. Viaja en un solo campo oculto, `cashHours`. */
export function CashHoursFields({ hours, disabled = false }: { hours?: CashDay[]; disabled?: boolean }) {
  const [limited, setLimited] = useState(!hours || hours.length > 0);
  const [rows, setRows] = useState<Row[]>(() => {
    const initial = hours?.length ? hours : DEFAULT_CASH_HOURS;
    return WEEKDAYS.map((_, index) => {
      const saved = initial.find((row) => row.day === index + 1);
      return { day: index + 1, works: Boolean(saved), opens: saved?.opens ?? initial[0].opens, closes: saved?.closes ?? initial[0].closes };
    });
  });
  const update = (day: number, change: Partial<Row>) => setRows((current) => current.map((row) => row.day === day ? { ...row, ...change } : row));
  const chosen = rows.filter((row) => row.works).map(({ day, opens, closes }) => ({ day, opens, closes }));
  const badOrder = chosen.some((row) => row.opens && row.closes && row.closes <= row.opens);
  const toggle = (on: boolean) => `min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors disabled:opacity-60 ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:bg-soft"}`;
  // Sin días marcados se envía un dato inválido a propósito: una lista vacía significaría «sin límite».
  const value = !limited ? "[]" : chosen.length ? JSON.stringify(chosen) : "";
  return <div className="space-y-3">
    <input type="hidden" name="cashHours" value={value}/>
    <div role="group" aria-label="Límite de horario" className="flex flex-wrap gap-2">
      <button type="button" disabled={disabled} aria-pressed={limited} onClick={() => setLimited(true)} className={toggle(limited)}>Con horario</button>
      <button type="button" disabled={disabled} aria-pressed={!limited} onClick={() => setLimited(false)} className={toggle(!limited)}>Sin límite</button>
    </div>
    {limited ? <>
      <ul className="divide-y divide-line rounded-xl border border-line">{rows.map((row) => { const name = WEEKDAYS[row.day - 1]; return <li key={row.day} className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-2">
        <button type="button" disabled={disabled} aria-pressed={row.works} aria-label={`${name}: ${row.works ? "trabaja" : "libre"}`} onClick={() => update(row.day, { works: !row.works })} className={`w-24 ${toggle(row.works)}`}>{name}</button>
        {row.works ? <span className="flex items-center gap-1.5 text-xs text-muted">
          <input type="time" required disabled={disabled} aria-label={`${name}: abre`} value={row.opens} onChange={(event) => update(row.day, { opens: event.target.value })} className="km-input w-[8.6rem] px-2"/>a
          <input type="time" required disabled={disabled} aria-label={`${name}: cierra`} value={row.closes} onChange={(event) => update(row.day, { closes: event.target.value })} className="km-input w-[8.6rem] px-2"/>
        </span> : <span className="px-2 text-xs text-muted">Libre</span>}
      </li>; })}</ul>
      {!chosen.length && <p role="alert" className="text-xs text-danger">Marca al menos un día de trabajo.</p>}
      {badOrder && <p role="alert" className="text-xs text-danger">La hora de cierre debe ser después de la de apertura.</p>}
      <p className="text-xs leading-5 text-muted">La caja abre y cierra sola a esas horas. Fuera de ellas no puede registrar pagos, iniciales ni reversos.</p>
    </> : <p className="text-xs leading-5 text-warning">Podrá cobrar cualquier día y a cualquier hora.</p>}
  </div>;
}
