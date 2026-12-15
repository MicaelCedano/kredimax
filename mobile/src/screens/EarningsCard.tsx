import { useMemo, useState } from "react";
import { StyleSheet, Text, View, Pressable, type GestureResponderEvent } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import type { EarningsSeries } from "../api";
import { money } from "../format";
import { colors } from "../theme";

// Misma lógica que la gráfica del inicio web (src/components/dashboard/earnings-chart.tsx).
const RANGES = [
  { key: "1D", days: 1, text: "hoy" },
  { key: "7D", days: 7, text: "los últimos 7 días" },
  { key: "1M", days: 30, text: "el último mes" },
  { key: "3M", days: 90, text: "los últimos 3 meses" },
  { key: "6M", days: 180, text: "los últimos 6 meses" },
  { key: "1A", days: 365, text: "el último año" },
  { key: "MAX", days: 0, text: "en total" },
] as const;

const DAY = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T12:00:00Z`);
const toDate = (t: number) => new Date(t).toISOString().slice(0, 10);
const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dateText = (d: string) => `${Number(d.slice(8, 10))} ${months[Number(d.slice(5, 7)) - 1]}`;
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;
const HEIGHT = 190;

type Point = { date: string; label: string; day: number; total: number };

export function EarningsCard({ invested, earnings }: { invested: number; earnings: EarningsSeries }) {
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("1D");
  const [width, setWidth] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const current = RANGES.find((r) => r.key === range)!;

  const { points, gain } = useMemo(() => {
    const byDay = new Map(earnings.days.map((r) => [r.d, r.profit]));
    if (current.key === "1D") {
      const byHour = new Map(earnings.hours.map((r) => [r.h, r.profit]));
      const rows: Point[] = [];
      let total = 0;
      for (let h = 0; h <= Math.min(23, Math.max(0, earnings.hourNow)); h++) {
        const day = byHour.get(h) ?? 0;
        total += day;
        rows.push({ date: earnings.today, label: `${h % 12 || 12}:00 ${h < 12 ? "a. m." : "p. m."}`, day, total: Math.round(total * 100) / 100 });
      }
      return { points: rows, gain: total };
    }
    const end = toTime(earnings.today);
    const first = earnings.days.length ? toTime(earnings.days[0].d) : end;
    const start = current.days ? end - (current.days - 1) * DAY : first;
    let total = earnings.days.reduce((sum, r) => (toTime(r.d) < start ? sum + r.profit : sum), 0);
    const base = total;
    const rows: Point[] = [];
    for (let t = Math.min(start, end); t <= end; t += DAY) {
      const date = toDate(t);
      const day = byDay.get(date) ?? 0;
      total += day;
      rows.push({ date, label: "", day, total: Math.round(total * 100) / 100 });
    }
    return { points: rows, gain: total - base };
  }, [earnings, current]);

  const positive = gain >= 0;
  const tone = positive ? colors.positive : colors.danger;
  const todayGain = earnings.days.find((r) => r.d === earnings.today)?.profit ?? 0;

  const geometry = useMemo(() => {
    const values = points.map((p) => p.total);
    const min = Math.min(...values), max = Math.max(...values);
    const pad = (max - min) * 0.15 || 1;
    const lo = min - pad, hi = max + pad;
    const step = points.length > 1 ? width / (points.length - 1) : 0;
    const xy = points.map((p, i) => [points.length > 1 ? i * step : width / 2, HEIGHT - 6 - ((p.total - lo) / (hi - lo)) * (HEIGHT - 14)] as const);
    // Curva suave (monotone aproximada con Catmull-Rom → Bézier), como la web.
    let line = xy.length ? `M${xy[0][0].toFixed(1)} ${xy[0][1].toFixed(1)}` : "";
    for (let i = 0; i < xy.length - 1; i++) {
      const p0 = xy[i - 1] ?? xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] ?? p2;
      const c1y = Math.min(Math.max(p1[1] + (p2[1] - p0[1]) / 6, Math.min(p1[1], p2[1])), Math.max(p1[1], p2[1]));
      const c2y = Math.min(Math.max(p2[1] - (p3[1] - p1[1]) / 6, Math.min(p1[1], p2[1])), Math.max(p1[1], p2[1]));
      line += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${c1y.toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    const area = xy.length ? `${line} L${xy[xy.length - 1][0].toFixed(1)} ${HEIGHT} L${xy[0][0].toFixed(1)} ${HEIGHT} Z` : "";
    return { xy, line, area };
  }, [points, width]);

  function touch(event: GestureResponderEvent) {
    if (!width || points.length < 2) return;
    const index = Math.round((event.nativeEvent.locationX / width) * (points.length - 1));
    setPick(Math.min(points.length - 1, Math.max(0, index)));
  }
  const picked = pick !== null ? points[pick] : null;
  const marker = pick !== null ? geometry.xy[pick] : null;

  return (
    <View>
      <Text style={s.label}>Total invertido</Text>
      <Text style={s.big} numberOfLines={1} adjustsFontSizeToFit>{money(invested)}</Text>
      <Text style={[s.gain, { color: tone }]}>{signed(gain)} <Text style={s.gainText}>ganados {current.key === "1D" ? "" : "en "}{current.text}</Text></Text>
      <Text style={s.today}>Hoy: <Text style={s.todayBold}>{signed(todayGain)}</Text> de ganancia</Text>
      <View style={s.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true} onResponderGrant={touch} onResponderMove={touch} onResponderRelease={() => setPick(null)} onResponderTerminate={() => setPick(null)}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            <Defs><LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={tone} stopOpacity="0.28" /><Stop offset="1" stopColor={tone} stopOpacity="0.02" /></LinearGradient></Defs>
            <Path d={geometry.area} fill="url(#fill)" />
            <Path d={geometry.line} fill="none" stroke={tone} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        ) : null}
        {marker && picked ? <View pointerEvents="none" style={[s.dot, { left: marker[0] - 5, top: marker[1] - 5, backgroundColor: tone }]} /> : null}
        {picked ? (
          <View pointerEvents="none" style={s.tip}>
            <Text style={s.tipTitle}>{picked.label ? `${dateText(picked.date)} · ${picked.label}` : dateText(picked.date)}</Text>
            <Text style={s.tipText}>{picked.label ? "Ganado esa hora" : "Ganado ese día"}: {money(picked.day)}</Text>
            <Text style={s.tipText}>Acumulado: {money(picked.total)}</Text>
          </View>
        ) : null}
      </View>
      <View style={s.ranges}>
        {RANGES.map((r) => (
          <Pressable key={r.key} onPress={() => { setRange(r.key); setPick(null); }} style={[s.range, r.key === range && s.rangeOn]}>
            <Text style={[s.rangeText, r.key === range && { color: colors.ink }]}>{r.key}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.foot}>Ganancia = interés de cada pago de cuota cobrado, más la mora cobrada (sin el pago inicial).</Text>
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 12, color: colors.muted },
  big: { fontSize: 30, fontWeight: "800", color: colors.ink, marginTop: 2 },
  gain: { fontSize: 14, fontWeight: "700", marginTop: 6 },
  gainText: { fontWeight: "400", color: colors.muted },
  today: { fontSize: 12, color: colors.muted, marginTop: 4 },
  todayBold: { fontWeight: "800", color: colors.ink },
  chart: { height: HEIGHT, marginTop: 14 },
  dot: { position: "absolute", width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: "#fff" },
  tip: { position: "absolute", top: 0, left: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 8 },
  tipTitle: { fontSize: 12, fontWeight: "800", color: colors.ink },
  tipText: { fontSize: 11, color: colors.muted, marginTop: 2 },
  ranges: { flexDirection: "row", backgroundColor: colors.canvas, borderRadius: 12, padding: 4, marginTop: 12, gap: 2 },
  range: { flex: 1, borderRadius: 9, paddingVertical: 8, alignItems: "center" },
  rangeOn: { backgroundColor: colors.surface, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  rangeText: { fontSize: 12, fontWeight: "700", color: colors.muted },
  foot: { fontSize: 11, color: colors.muted, marginTop: 10 },
});
