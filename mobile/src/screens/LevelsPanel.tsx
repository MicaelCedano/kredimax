import { Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import type { LevelStats } from "../api";
import { count, money } from "../format";
import { ArrowDownRight, ArrowUpRight, Award, Crown, Gem, Medal, Shield, Sparkles, Star, Trophy, type LucideIcon } from "../icons";
import { Columns } from "../layout";
import { openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Line, Panel, Progress, SectionTitle } from "../ui";

const icons: Record<string, LucideIcon> = { medal: Medal, award: Award, crown: Crown, gem: Gem, star: Star, shield: Shield, trophy: Trophy, sparkles: Sparkles };
const kinds: Record<string, string> = { promotion: "subió", demotion: "bajó", manual: "cambio manual" };

const channels = (hex: string) => { const n = Number.parseInt(hex.slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** color-mix(in srgb, color X%, blanco|negro) de la web. */
const mix = (hex: string, share: number, target: 0 | 255) => `rgb(${channels(hex).map((v) => Math.round(v * share + target * (1 - share))).join(",")})`;
const readableOn = (hex: string) => { const [r, g, b] = channels(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? "#1F2937" : "#FFFFFF"; };

export function LevelBadge({ id, name, color, icon }: { id: string; name: string; color: string; icon: string }) {
  const Icon = icons[icon] ?? Medal;
  const fg = readableOn(color);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, borderWidth: 1, borderColor: mix(color, 0.7, 0), overflow: "hidden", paddingHorizontal: 9, paddingVertical: 3 }}>
      <Svg style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} width="150%" height="150%">
        <Defs><LinearGradient id={`level-${id}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={mix(color, 0.55, 255)} /><Stop offset="0.45" stopColor={color} /><Stop offset="1" stopColor={mix(color, 0.72, 0)} /></LinearGradient></Defs>
        <Rect width="100%" height="100%" fill={`url(#level-${id})`} />
      </Svg>
      <View><Icon size={12} color={fg} /></View><Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.3, color: fg }}>{name}</Text>
    </View>
  );
}

/** Mismo panel que LevelStatsPanel en el inicio web. */
export function LevelsPanel({ stats }: { stats: LevelStats }) {
  const s = useStyles();
  const { c } = useTheme();
  if (!stats.enabled || !stats.levels?.length) return null;
  const pairs = stats.levels.flatMap((level, index, all) => index % 2 ? [] : [all.slice(index, index + 2)]);
  const total = stats.levels.reduce((sum, level) => sum + level.customers, 0) || 1;
  return (
    <Panel>
      <SectionTitle icon={Medal}>Niveles de clientes</SectionTitle>
      <View style={s.moves}>
        <View style={s.move}><ArrowUpRight size={14} color={c.positive} /><Text style={s.text}><Text style={s.bold}>{stats.promotions30 ?? 0}</Text> ascensos (30 días)</Text></View>
        <View style={s.move}><ArrowDownRight size={14} color={c.danger} /><Text style={s.text}><Text style={s.bold}>{stats.demotions30 ?? 0}</Text> descensos (30 días)</Text></View>
        <Text style={s.text}><Text style={s.bold}>{stats.completedLoans ?? 0}</Text> financiamientos completados</Text>
      </View>
      <View style={{ gap: 12 }}>
        {pairs.map((pair) => <Columns key={pair[0].id} gap={12}>{pair.map((level) => (
          <View key={level.id} style={[s.level, !level.active && { opacity: 0.6 }]}>
            <View style={s.levelTop}><LevelBadge {...level} /><Text style={s.levelCount}>{count(level.customers)}</Text></View>
            <Progress height={10} percent={(level.customers / total) * 100} color={level.color} label={`Clientes en ${level.name}`} />
            <View style={{ gap: 4 }}>
              <Line label="Capital financiado" value={money(level.financedCapital)} />
              <Line label="Mora (clientes)" value={`${level.overdueCustomers} · ${Number(level.delinquencyRate)}%`} />
              <Line label="Pagos puntuales" value={level.onTimePercent === null ? "sin datos" : `${Number(level.onTimePercent)}%`} />
              <Line label="Completados / activos" value={`${level.completedLoans} / ${level.activeLoans}`} />
            </View>
          </View>
        ))}</Columns>)}
      </View>
      {stats.recent?.length ? (
        <View style={s.recent}>{stats.recent.map((item, index) => <Text key={`${item.at}-${index}`} style={s.text}><Text style={s.bold}>{item.customer}</Text> {kinds[item.kind] ?? item.kind}: {item.from ? `${item.from} → ` : ""}{item.to}</Text>)}</View>
      ) : null}
      <Text accessibilityRole="link" onPress={() => openWeb("/configuracion/niveles")} style={s.link}>Configurar niveles</Text>
    </Panel>
  );
}

const useStyles = themed((c) => ({
  moves: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 6, marginTop: 12, marginBottom: 16 },
  move: { flexDirection: "row", alignItems: "center", gap: 4 },
  text: { fontSize: 13, lineHeight: 19, color: c.muted },
  bold: { fontWeight: "700", color: c.ink },
  level: { borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 16, gap: 10 },
  levelTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  levelCount: { fontSize: 18, fontWeight: "700", color: c.ink },
  recent: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line, gap: 6 },
  link: { alignSelf: "flex-start", paddingTop: 14, fontSize: 13, fontWeight: "600", color: c.accent },
}));
