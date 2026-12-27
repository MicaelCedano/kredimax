import { useMemo, useState } from "react";
import { Text, View, Pressable, type GestureResponderEvent } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import type { EarningsSeries } from "../api";
import { AREA_OPACITY, CHART_MARGIN, chartGeometry, earningsPoints } from "../chart";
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
  { key: "MAX", days: 0, text: "total" },
] as const;

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;
const HEIGHT = 200;

/** Como el recuadro de la web: junto al punto, y al otro lado si no cabe. */
function tipPosition([x, y]: readonly [number, number], tip: { width: number; height: number }, width: number) {
  const right = x + 10 + tip.width <= width;
  return { left: Math.max(0, right ? x + 10 : x - 10 - tip.width), top: y > HEIGHT / 2 ? Math.max(0, y - 10 - tip.height) : y + 10 };
}

export function EarningsCard({ invested, earnings }: { invested: number; earnings: EarningsSeries }) {
  const s = useStyles();
  const { c } = useTheme();
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("1D");
  const [width, setWidth] = useState(0);
  const [tip, setTip] = useState({ width: 190, height: 72 });
  const [pick, setPick] = useState<number | null>(null);
  const current = RANGES.find((r) => r.key === range)!;

  const { points, gain } = useMemo(() => earningsPoints(earnings.days, earnings.today, current.days), [earnings, current]);

  const positive = gain >= 0;
  const tone = positive ? c.positive : c.danger;
  const accrued = useMemo(() => earnings.days.reduce((sum, r) => sum + r.profit, 0), [earnings]);
  const todayGain = earnings.days.find((r) => r.d === earnings.today)?.profit ?? 0;

  const geometry = useMemo(() => (width > 0 ? chartGeometry(points, width, HEIGHT) : null), [points, width]);

  function touch(event: GestureResponderEvent) {
    if (!width || points.length < 2) return;
    const index = Math.round(((event.nativeEvent.locationX - CHART_MARGIN.side) / (width - 2 * CHART_MARGIN.side)) * (points.length - 1));
    setPick(Math.min(points.length - 1, Math.max(0, index)));
  }
  const picked = pick !== null ? points[pick] : null;
  const marker = pick !== null ? geometry?.xy[pick] : null;

  return (
    <View>
      <Text style={s.label}>Capital invertido + interés generado</Text>
      <Text style={s.big} numberOfLines={1} adjustsFontSizeToFit>{money(invested + accrued)}</Text>
      <Text style={s.today}>Capital {money(invested)} · interés generado <Text style={{ color: c.positive, fontWeight: "700" }}>+{money(accrued)}</Text></Text>
      <Text style={[s.gain, { color: tone }]}>{signed(gain)} <Text style={s.gainText}>ganados {current.key === "1D" ? "" : "en "}{current.text}</Text></Text>
      {current.key !== "1D" ? <Text style={s.today}>Hoy: <Text style={s.todayBold}>{signed(todayGain)}</Text> de ganancia</Text> : null}
      <View style={s.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible accessibilityRole="image" accessibilityLabel={`Ganancia acumulada en ${current.text}`}
        onStartShouldSetResponder={() => true} onResponderGrant={touch} onResponderMove={touch}>
        {geometry ? (
          <Svg width={width} height={HEIGHT} style={{ position: "absolute", left: 0, top: 0 }}>
            <Defs><LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={tone} stopOpacity={AREA_OPACITY.from} /><Stop offset="1" stopColor={tone} stopOpacity={AREA_OPACITY.to} /></LinearGradient></Defs>
            <Path d={geometry.area} fill="url(#fill)" fillOpacity={AREA_OPACITY.fill} />
            {marker ? <Path d={`M${marker[0]} ${CHART_MARGIN.top} V${HEIGHT}`} stroke={c.muted} strokeWidth={1} strokeDasharray="3 3" /> : null}
            <Path d={geometry.line} fill="none" stroke={tone} strokeWidth={2.5} />
          </Svg>
        ) : null}
        {marker && picked ? <View pointerEvents="none" style={[s.dot, { left: marker[0] - 5, top: marker[1] - 5, backgroundColor: tone }]} /> : null}
        {marker && picked ? (
          <View pointerEvents="none" onLayout={(e) => setTip(e.nativeEvent.layout)} style={[s.tip, tipPosition(marker, tip, width)]}>
            <Text style={s.tipTitle}>{dayMonth(picked.date)}</Text>
            <Text style={s.tipText}>Ganado ese día: <Text style={s.tipBold}>{money(picked.day)}</Text></Text>
            <Text style={s.tipText}>Acumulado: <Text style={s.tipBold}>{money(picked.total)}</Text></Text>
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
  tip: { position: "absolute", backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  tipBold: { fontWeight: "700", color: c.ink },
  tipTitle: { fontSize: 13, fontWeight: "600", color: c.ink },
  tipText: { fontSize: 13, color: c.muted, marginTop: 2 },
  ranges: { flexDirection: "row", backgroundColor: c.soft, borderRadius: 12, padding: 4, marginTop: 12, gap: 2 },
  range: { flex: 1, borderRadius: 9, paddingVertical: 8, alignItems: "center" },
  rangeOn: { backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  rangeText: { fontSize: 13, fontWeight: "600", color: c.muted },
  foot: { fontSize: 11, color: c.muted, lineHeight: 16, marginTop: 12 },
}));
