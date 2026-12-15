import { FlexWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { Earnings } from "../api";

const BG = "#101114";
const CYAN = "#4FD1E8";
const UP = "#3DDC84";
const DOWN = "#FF5A5F";
const SOFT = "#9AA3B2";

function shortMoney(value: number): string {
  return `RD$ ${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

/** Gráfica de área de los últimos 7 días (línea + relleno degradado). */
function areaSvg(days: Earnings["days"], width: number, height: number, color: string): string {
  const max = Math.max(...days.map((day) => day.profit), 1);
  const step = width / (days.length - 1);
  const points = days.map((day, index) => [index * step, height - 3 - (day.profit / max) * (height - 12)] as const);
  const line = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${width} ${height} L0 ${height} Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.55"/><stop offset="1" stop-color="${color}" stop-opacity="0.04"/></linearGradient></defs>
<path d="${area}" fill="url(#g)"/><path d="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export function EarningsWidget({ data, message, width, height }: { data?: Earnings; message?: string; width: number; height: number }) {
  const chartWidth = Math.max(80, width - 28);
  const chartHeight = Math.max(36, height - 112);
  // Color según la tendencia: ¿hoy rinde igual o más que el promedio de los 6 días anteriores?
  const previous = data ? data.days.slice(0, -1).reduce((sum, day) => sum + day.profit, 0) / Math.max(1, data.days.length - 1) : 0;
  const up = data ? data.todayProfit >= previous : true;
  const color = up ? UP : DOWN;
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: "match_parent", width: "match_parent", backgroundColor: BG, borderRadius: 22, padding: 14, flexDirection: "column", justifyContent: "space-between" }}>
      {data ? (
        <>
          <FlexWidget style={{ width: "match_parent", flexDirection: "column" }}>
            <TextWidget text="Kredimax" style={{ fontSize: 13, color: CYAN, fontWeight: "bold" }} />
            <TextWidget text={shortMoney(data.periodProfit)} style={{ fontSize: 24, color: "#FFFFFF", fontWeight: "bold" }} />
            <TextWidget text={`${up ? "▲" : "▼"} Hoy ${shortMoney(data.todayProfit)} · últimos ${data.periodDays} días`} style={{ fontSize: 12, color }} />
          </FlexWidget>
          <SvgWidget svg={areaSvg(data.days, chartWidth, chartHeight, color)} style={{ width: chartWidth, height: chartHeight }} />
          <TextWidget text={`Invertido ${shortMoney(data.invested)}`} style={{ fontSize: 11, color: SOFT }} />
        </>
      ) : (
        <TextWidget text={message ?? "Cargando…"} style={{ fontSize: 13, color: "#FFFFFF" }} maxLines={3} />
      )}
    </FlexWidget>
  );
}
