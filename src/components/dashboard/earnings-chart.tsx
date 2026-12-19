"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDop } from "@/lib/format-money";

export type EarningsDay = { d: string; collected: string; profit: string };
export type EarningsData = { invested: string; today: string; hourNow: number; hours: { h: number; profit: string }[]; days: EarningsDay[] };

const RANGES = [
  { key: "1D", label: "1D", days: 1, text: "hoy" },
  { key: "7D", label: "7D", days: 7, text: "los últimos 7 días" },
  { key: "1M", label: "1M", days: 30, text: "el último mes" },
  { key: "3M", label: "3M", days: 90, text: "los últimos 3 meses" },
  { key: "6M", label: "6M", days: 180, text: "los últimos 6 meses" },
  { key: "1A", label: "1A", days: 365, text: "el último año" },
  { key: "MAX", label: "MAX", days: 0, text: "en total" },
] as const;

const DAY = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T12:00:00Z`);
const toDate = (t: number) => new Date(t).toISOString().slice(0, 10);
const fmt = (n: number) => formatDop(n.toFixed(2));

export function EarningsChart({ data }: { data: EarningsData }) {
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("1D");
  const byDay = useMemo(() => new Map(data.days.map((r) => [r.d, { profit: Number(r.profit), collected: Number(r.collected) }])), [data.days]);
  const current = RANGES.find((r) => r.key === range)!;

  const { points, gain } = useMemo(() => {
    if (current.key === "1D") {
      const byHour = new Map(data.hours.map((r) => [r.h, Number(r.profit)]));
      const rows: { date: string; label: string; day: number; total: number }[] = [];
      let total = 0;
      for (let h = 0; h <= Math.min(23, Math.max(0, data.hourNow)); h++) {
        const day = byHour.get(h) ?? 0;
        total += day;
        rows.push({ date: data.today, label: `${h % 12 || 12}:00 ${h < 12 ? "a. m." : "p. m."}`, day, total: Math.round(total * 100) / 100 });
      }
      return { points: rows, gain: total };
    }
    const end = toTime(data.today);
    const first = data.days.length ? toTime(data.days[0].d) : end;
    const start = current.days ? end - (current.days - 1) * DAY : first;
    // Acumulado de toda la historia: la curva sube con cada cobro y el periodo muestra solo su tramo.
    let total = data.days.reduce((sum, r) => (toTime(r.d) < start ? sum + Number(r.profit) : sum), 0);
    const base = total;
    const rows: { date: string; label: string; day: number; total: number }[] = [];
    for (let t = Math.min(start, end); t <= end; t += DAY) {
      const date = toDate(t);
      const day = byDay.get(date)?.profit ?? 0;
      total += day;
      rows.push({ date, label: "", day, total: Math.round(total * 100) / 100 });
    }
    return { points: rows, gain: total - base };
  }, [byDay, current, data.days, data.hours, data.hourNow, data.today]);

  const [lo, hi] = useMemo(() => {
    const values = points.map((p) => p.total);
    const min = Math.min(...values), max = Math.max(...values);
    const pad = (max - min) * 0.15 || 1;
    return [min - pad, max + pad];
  }, [points]);

  // Interés devengado hasta este momento: días anteriores completos + las horas de hoy transcurridas.
  const hoursGain = useMemo(() => data.hours.filter((r) => r.h <= data.hourNow).reduce((sum, r) => sum + Number(r.profit), 0), [data.hours, data.hourNow]);
  const accruedTotal = useMemo(() => data.days.reduce((sum, r) => (r.d < data.today ? sum + Number(r.profit) : sum), 0) + hoursGain, [data.days, data.today, hoursGain]);
  const todayGain = hoursGain;
  const positive = gain >= 0;
  const tone = positive ? "var(--positive)" : "var(--danger)";
  const dateText = (date: string) => new Intl.DateTimeFormat("es-DO", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

  return <div>
    <p className="text-xs text-muted">Capital invertido + interés generado</p>
    <p className="km-amount mt-1 text-3xl font-bold tracking-tight text-ink sm:text-4xl">{fmt(Number(data.invested) + accruedTotal)}</p>
    <p className="mt-1 text-xs text-muted">Capital {formatDop(data.invested)} · interés generado <b className="text-positive">+{fmt(accruedTotal)}</b></p>
    <p className="mt-2 text-sm font-semibold" style={{ color: tone }}>{positive ? "+" : "−"}{fmt(Math.abs(gain))} <span className="font-normal text-muted">ganados {current.key === "1D" ? "" : "en "}{current.text}</span></p>
    <p className="mt-1 text-xs text-muted">Hoy: <b className="text-ink">{todayGain >= 0 ? "+" : "−"}{fmt(Math.abs(todayGain))}</b> de ganancia</p>
    <div className="mt-4 h-[200px] w-full" role="img" aria-label={`Ganancia acumulada en ${current.text}`}>
      <ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
        <defs><linearGradient id="earnings-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={tone} stopOpacity={0.28}/><stop offset="100%" stopColor={tone} stopOpacity={0.02}/></linearGradient></defs>
        <XAxis dataKey="date" hide/>
        <YAxis hide domain={[lo, hi]}/>
        <Tooltip cursor={{ stroke: "var(--muted)", strokeDasharray: "3 3" }} content={({ active, payload }) => {
          const row = active && payload?.[0]?.payload as { date: string; label: string; day: number; total: number } | undefined;
          if (!row) return null;
          return <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-sm"><p className="font-semibold text-ink">{row.label ? `${dateText(row.date)} · ${row.label}` : dateText(row.date)}</p><p className="mt-1 text-muted">{row.label ? "Ganado esa hora:" : "Ganado ese día:"} <b className="text-ink">{fmt(row.day)}</b></p><p className="text-muted">Acumulado: <b className="text-ink">{fmt(row.total)}</b></p></div>;
        }}/>
        <Area isAnimationActive={false} type="monotone" dataKey="total" stroke={tone} fill="url(#earnings-fill)" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }}/>
      </AreaChart></ResponsiveContainer>
    </div>
    <div className="mt-3 flex justify-between gap-1 rounded-xl bg-soft p-1" role="tablist" aria-label="Rango de fechas">
      {RANGES.map((r) => <button key={r.key} type="button" role="tab" aria-selected={r.key === range} onClick={() => setRange(r.key)} className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${r.key === range ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{r.label}</button>)}
    </div>
  </div>;
}
