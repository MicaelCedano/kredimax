import { FlexWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { Earnings } from "../api";

const BG = "#101114";
const CYAN = "#4FD1E8";
const UP = "#3DDC84";
const DOWN = "#FF5A5F";
const SOFT = "#9AA3B2";

function shortMoney(value: number): string {
  return `RD$ ${Math.round(Math.abs(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}
const signed = (value: number) => `${value >= 0 ? "+" : "−"}${shortMoney(value)}`;

/** Igual que la gráfica del inicio web: ganancia acumulada (área), no barras por día. */
function areaSvg(days: Earnings["days"], width: number, height: number, color: string): string {
  let total = 0;
  const cumulative = days.map((day) => (total += day.profit));
  const min = Math.min(...cumulative);
  const max = Math.max(...cumulative);
  const pad = (max - min) * 0.15 || 1;
  const lo = min - pad;
  const hi = max + pad;
  const step = width / Math.max(1, cumulative.length - 1);
  const points = cumulative.map((value, index) => [index * step, height - ((value - lo) / (hi - lo)) * height] as const);
  const line = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${width.toFixed(1)} ${height} L0 ${height} Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${area}" fill="${color}" fill-opacity="0.28"/><path d="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// OJO: esta librería no admite fragmentos (<>...</>); todo va dentro de FlexWidget.
export function EarningsWidget({ data, message, width, height }: { data?: Earnings; message?: string; width: number; height: number }) {
  const chartWidth = Math.max(80, Math.round(width - 28));
  const chartHeight = Math.max(36, Math.round(height - 130));
  const color = data && data.periodProfit < 0 ? DOWN : UP;
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: "match_parent", width: "match_parent", backgroundColor: BG, borderRadius: 22, padding: 14, flexDirection: "column", justifyContent: "space-between" }}>
      {data ? (
        <FlexWidget style={{ width: "match_parent", height: "match_parent", flexDirection: "column", justifyContent: "space-between" }}>
          <FlexWidget style={{ width: "match_parent", flexDirection: "column" }}>
            <TextWidget text="Total invertido" style={{ fontSize: 13, color: CYAN, fontWeight: "bold" }} />
            <TextWidget text={shortMoney(data.invested)} style={{ fontSize: 24, color: "#FFFFFF", fontWeight: "bold" }} />
            <TextWidget text={`${signed(data.periodProfit)} ganados en los últimos ${data.periodDays} días`} style={{ fontSize: 12, color }} />
          </FlexWidget>
          <SvgWidget svg={areaSvg(data.days, chartWidth, chartHeight, color)} style={{ width: chartWidth, height: chartHeight }} />
          <TextWidget text={`Hoy: ${signed(data.todayProfit)} de ganancia`} style={{ fontSize: 11, color: SOFT }} />
        </FlexWidget>
      ) : (
        <TextWidget text={message ?? "Cargando…"} style={{ fontSize: 13, color: "#FFFFFF" }} maxLines={3} />
      )}
    </FlexWidget>
  );
}
