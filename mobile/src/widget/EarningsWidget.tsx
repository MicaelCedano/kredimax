import { FlexWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { Earnings } from "../api";
import { dateTime } from "../format";
import { AREA_OPACITY, chartGeometry, earningsPoints } from "../chart";

// Colores del modo oscuro de la web (src/theme.tsx).
const BG = "#1C1C1E";
const INK = "#F5F5F7";
const UP = "#7BDC8B";
const DOWN = "#FF9C95";
const SOFT = "#A1A1A6";

function shortMoney(value: number): string {
  return `RD$${Math.round(Math.abs(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}
const signed = (value: number) => `${value >= 0 ? "+" : "−"}${shortMoney(value)}`;

/** La misma gráfica del inicio de la web y de la app (src/chart.ts), con los últimos días. */
function areaSvg(days: Earnings["days"], width: number, height: number, color: string): string {
  const { points } = earningsPoints(days, days[days.length - 1]?.d ?? new Date().toISOString().slice(0, 10), days.length);
  const { line, area } = chartGeometry(points, width, height);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${AREA_OPACITY.from}"/><stop offset="1" stop-color="${color}" stop-opacity="${AREA_OPACITY.to}"/></linearGradient></defs><path d="${area}" fill="url(#fill)" fill-opacity="${AREA_OPACITY.fill}"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2.5"/></svg>`;
}

// OJO: esta librería no admite fragmentos (<>...</>); todo va dentro de FlexWidget.
export function EarningsWidget({ data, message, stale, width, height }: { data?: Earnings; message?: string; stale?: boolean; width: number; height: number }) {
  const chartWidth = Math.max(80, Math.round(width - 28));
  const chartHeight = Math.max(36, Math.round(height - 130));
  const color = data && data.periodProfit < 0 ? DOWN : UP;
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: "match_parent", width: "match_parent", backgroundColor: BG, borderRadius: 22, padding: 14, flexDirection: "column", justifyContent: "space-between" }}>
      {data ? (
        <FlexWidget style={{ width: "match_parent", height: "match_parent", flexDirection: "column", justifyContent: "space-between" }}>
          <FlexWidget style={{ width: "match_parent", flexDirection: "column" }}>
            <TextWidget text="Capital invertido + interés generado" style={{ fontSize: 12, color: SOFT }} />
            <TextWidget text={shortMoney(data.invested + (data.accrued ?? 0))} style={{ fontSize: 24, color: INK, fontWeight: "bold" }} />
            <TextWidget text={`${signed(data.periodProfit)} ganados en los últimos ${data.periodDays} días`} style={{ fontSize: 12, color }} />
          </FlexWidget>
          <SvgWidget svg={areaSvg(data.days, chartWidth, chartHeight, color)} style={{ width: chartWidth, height: chartHeight }} />
          <TextWidget text={stale ? `Sin conexión · datos del ${dateTime(data.updatedAt)}` : `Hoy: ${signed(data.todayProfit)} de ganancia`} style={{ fontSize: 11, color: SOFT }} />
        </FlexWidget>
      ) : (
        <TextWidget text={message ?? "Cargando…"} style={{ fontSize: 13, color: INK }} maxLines={3} />
      )}
    </FlexWidget>
  );
}
