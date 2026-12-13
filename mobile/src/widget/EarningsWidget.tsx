import { FlexWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { Earnings } from "../api";

const NAVY = "#12294B";
const SOFT = "#BFD3F2";

function shortMoney(value: number): string {
  return `RD$ ${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

function barsSvg(days: Earnings["days"], width: number, height: number): string {
  const max = Math.max(...days.map((day) => day.profit), 1);
  const gap = 8;
  const barWidth = (width - gap * (days.length - 1)) / days.length;
  const bars = days.map((day, index) => {
    const h = Math.max(day.profit > 0 ? 4 : 2, (day.profit / max) * (height - 4));
    const isToday = index === days.length - 1;
    return `<rect x="${index * (barWidth + gap)}" y="${height - h}" width="${barWidth}" height="${h}" rx="4" fill="${isToday ? "#64D2FF" : "#3B73C2"}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${bars}</svg>`;
}

export function EarningsWidget({ data, message, width, height }: { data?: Earnings; message?: string; width: number; height: number }) {
  const chartWidth = Math.max(80, width - 28);
  const chartHeight = Math.max(40, height - 98);
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: "match_parent", width: "match_parent", backgroundColor: NAVY, borderRadius: 20, padding: 14, flexDirection: "column", justifyContent: "space-between" }}>
      <FlexWidget style={{ width: "match_parent", flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <TextWidget text="Ganancias" style={{ fontSize: 13, color: SOFT, fontWeight: "bold" }} />
        {data ? <TextWidget text={`Hoy ${shortMoney(data.todayProfit)}`} style={{ fontSize: 15, color: "#FFFFFF", fontWeight: "bold" }} /> : null}
      </FlexWidget>
      {data ? (
        <>
          <SvgWidget svg={barsSvg(data.days, chartWidth, chartHeight)} style={{ width: chartWidth, height: chartHeight }} />
          <FlexWidget style={{ width: "match_parent", flexDirection: "row", justifyContent: "space-between" }}>
            <TextWidget text={`${data.periodDays} días ${shortMoney(data.periodProfit)}`} style={{ fontSize: 12, color: SOFT }} />
            <TextWidget text={`Invertido ${shortMoney(data.invested)}`} style={{ fontSize: 12, color: SOFT }} />
          </FlexWidget>
        </>
      ) : (
        <TextWidget text={message ?? "Cargando…"} style={{ fontSize: 13, color: "#FFFFFF" }} maxLines={3} />
      )}
    </FlexWidget>
  );
}
