// La gráfica de ganancias de la web (src/components/dashboard/earnings-chart.tsx, Recharts) dibujada a mano:
// mismos puntos, mismo margen vertical y misma curva. La usan el inicio de la app y el widget.
const DAY = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T12:00:00Z`);
const toDate = (t: number) => new Date(t).toISOString().slice(0, 10);

export type ChartPoint = { date: string; day: number; total: number };

/** Ganancia acumulada por día; el primer punto es 0 (el día anterior al periodo). `span` 0 = desde el primer día con datos. */
export function earningsPoints(days: { d: string; profit: number }[], today: string, span: number): { points: ChartPoint[]; gain: number } {
  const byDay = new Map(days.map((row) => [row.d, row.profit]));
  const end = toTime(today);
  const first = days.length ? toTime(days[0].d) : end;
  const start = Math.min(span ? end - (span - 1) * DAY : first, end);
  const points: ChartPoint[] = [{ date: toDate(start - DAY), day: 0, total: 0 }];
  let total = 0;
  for (let t = start; t <= end; t += DAY) {
    const date = toDate(t);
    const day = byDay.get(date) ?? 0;
    total += day;
    points.push({ date, day, total: Math.round(total * 100) / 100 });
  }
  return { points, gain: total };
}

const sign = (n: number) => (n < 0 ? -1 : 1);

/** Interpolación monótona de Steffen: la misma de `type="monotone"` en Recharts (d3 curveMonotoneX). */
function monotone(xy: readonly (readonly [number, number])[]): string {
  const n = xy.length;
  const slope = (i: number) => (xy[i + 1][1] - xy[i][1]) / (xy[i + 1][0] - xy[i][0]);
  const at = ([x, y]: readonly [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  if (n < 3) return xy.map((point, i) => `${i ? "L" : "M"}${at(point)}`).join(" ");
  const tangents = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = xy[i][0] - xy[i - 1][0], h1 = xy[i + 1][0] - xy[i][0], s0 = slope(i - 1), s1 = slope(i);
    tangents[i] = (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs((s0 * h1 + s1 * h0) / (h0 + h1)));
  }
  tangents[0] = (3 * slope(0) - tangents[1]) / 2;
  tangents[n - 1] = (3 * slope(n - 2) - tangents[n - 2]) / 2;
  let path = `M${at(xy[0])}`;
  for (let i = 0; i < n - 1; i++) {
    const dx = (xy[i + 1][0] - xy[i][0]) / 3;
    path += ` C${at([xy[i][0] + dx, xy[i][1] + dx * tangents[i]])} ${at([xy[i + 1][0] - dx, xy[i + 1][1] - dx * tangents[i + 1]])} ${at(xy[i + 1])}`;
  }
  return path;
}

/** Márgenes de la web: 8 arriba, 4 a cada lado, 0 abajo; 15% de aire por encima y por debajo de la curva. */
export const CHART_MARGIN = { top: 8, side: 4 };
export function chartGeometry(points: ChartPoint[], width: number, height: number) {
  const values = points.map((point) => point.total);
  const min = Math.min(...values), max = Math.max(...values);
  const pad = (max - min) * 0.15 || 1;
  const lo = min - pad, hi = max + pad;
  const step = (width - 2 * CHART_MARGIN.side) / Math.max(1, points.length - 1);
  const y = (value: number) => height - ((value - lo) / (hi - lo)) * (height - CHART_MARGIN.top);
  const xy = points.map((point, i) => [CHART_MARGIN.side + i * step, y(point.total)] as const);
  const base = y(Math.min(hi, Math.max(lo, 0))).toFixed(2); // Recharts rellena hasta el cero, no hasta el borde
  const line = monotone(xy);
  return { xy, line, area: `${line} L${xy[xy.length - 1][0].toFixed(2)} ${base} L${xy[0][0].toFixed(2)} ${base} Z` };
}
/** Relleno de la web: degradado 28% → 2% con la opacidad 0.6 que Recharts aplica al área. */
export const AREA_OPACITY = { from: 0.28, to: 0.02, fill: 0.6 };
