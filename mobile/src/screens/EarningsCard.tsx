import { useMemo, useState } from "react";
import { Text, View, Pressable, type GestureResponderEvent } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import type { EarningsSeries } from "../api";
import { dayMonth, money } from "../format";
import { themed, useTheme } from "../theme";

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
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;
const HEIGHT = 200;

type Point = { date: string; day: number; total: number };

export function EarningsCard({ invested, earnings }: { invested: number; earnings: EarningsSeries }) {
  const s = useStyles();
  const { c } = useTheme();
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("1D");
  const [width, setWidth] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const current = RANGES.find((r) => r.key === range)!;

  const { points, gain } = useMemo(() => {
    const byDay = new Map(earnings.days.map((r) => [r.d, r.profit]));
    // Siempre por días: el primer punto es 0 (el día anterior al periodo) y la curva sube con el interés generado.
    const end = toTime(earnings.today);
    const first = earnings.days.length ? toTime(earnings.days[0].d) : end;
    const start = Math.min(current.days ? end - (current.days - 1) * DAY : first, end);
    const rows: Point[] = [{ date: toDate(start - DAY), day: 0, total: 0 }];
    let total = 0;
    for (let t = start; t <= end; t += DAY) {
      const date = toDate(t);
      const day = byDay.get(date) ?? 0;
      total += day;
      rows.push({ date, day, total: Math.round(total * 100) / 100 });
    }
    return { points: rows, gain: total };
  }, [earnings, current]);

  const positive = gain >= 0;
  const tone = positive ? c.positive : c.danger;
  const accrued = useMemo(() => earnings.days.reduce((sum, r) => sum + r.profit, 0), [earnings]);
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
      <Text style={s.label}>Capital invertido + interés generado</Text>
      <Text style={s.big} numberOfLines={1} adjustsFontSizeToFit>{money(invested + accrued)}</Text>
      <Text style={s.today}>Capital {money(invested)} · interés generado <Text style={{ color: c.positive, fontWeight: "700" }}>+{money(accrued)}</Text></Text>
      <Text style={[s.gain, { color: tone }]}>{signed(gain)} <Text style={s.gainText}>ganados {current.key === "1D" ? "" : "en "}{current.text}</Text></Text>
      {current.key !== "1D" ? <Text style={s.today}>Hoy: <Text style={s.todayBold}>{signed(todayGain)}</Text> de ganancia</Text> : null}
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
            <Text style={s.tipTitle}>{dayMonth(picked.date)}</Text>
            <Text style={s.tipText}>Ganado ese día: {money(picked.day)}</Text>
            <Text style={s.tipText}>Acumulado: {money(picked.total)}</Text>
          </View>
        ) : null}
      </View>
      <View style={s.ranges}>
        {RANGES.map((r) => (
          <Pressable key={r.key} onPress={() => { setRange(r.key); setPick(null); }} style={[s.range, r.key === range && s.rangeOn]}>
            <Text style={[s.rangeText, r.key === range && { color: c.ink }]}>{r.key}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.foot}>Ganancia = interés devengado día a día de cada financiamiento (no depende de cuándo se cobra), más la mora cobrada.</Text>
    </View>
  );
}

const useStyles = themed((c) => ({
  label: { fontSize: 13, color: c.muted },
  big: { fontSize: 30, letterSpacing: -1, fontWeight: "700", color: c.ink, marginTop: 2 },
  gain: { fontSize: 14, fontWeight: "600", marginTop: 8 },
  gainText: { fontWeight: "400", color: c.muted },
  today: { fontSize: 13, lineHeight: 19, color: c.muted, marginTop: 4 },
  todayBold: { fontWeight: "800", color: c.ink },
  chart: { height: HEIGHT, marginTop: 16 },
  dot: { position: "absolute", width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: c.surface },
  tip: { position: "absolute", top: 0, left: 0, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: 10, padding: 8 },
  tipTitle: { fontSize: 12, fontWeight: "800", color: c.ink },
  tipText: { fontSize: 11, color: c.muted, marginTop: 2 },
  ranges: { flexDirection: "row", backgroundColor: c.soft, borderRadius: 12, padding: 4, marginTop: 12, gap: 2 },
  range: { flex: 1, borderRadius: 9, paddingVertical: 8, alignItems: "center" },
  rangeOn: { backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  rangeText: { fontSize: 13, fontWeight: "600", color: c.muted },
  foot: { fontSize: 11, color: c.muted, lineHeight: 16, marginTop: 12 },
}));
