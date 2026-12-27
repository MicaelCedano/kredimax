import { useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import type { FileSource } from "./api";
import { initials } from "./format";
import { ChevronDown, Inbox, type LucideIcon } from "./icons";
import { useLayout } from "./layout";
import { themed, useTheme } from "./theme";

const logo = require("../assets/logo.png");
/** Mismo logo y proporción que BrandLogo en la web. */
export function BrandLogo({ width }: { width: number }) {
  return <Image source={logo} accessibilityLabel="KrediMax" style={{ width, height: (width * 95) / 390, borderRadius: 6 }} resizeMode="contain" />;
}

/** km-primary / km-secondary; positive y danger para la decisión de una solicitud. */
export function Button({ label, onPress, kind = "primary", disabled, busy, icon: Icon, iconRight: IconRight, small }: {
  label: string; onPress: () => void; kind?: "primary" | "secondary" | "positive" | "danger" | "outline" | "link"; disabled?: boolean; busy?: boolean; icon?: LucideIcon; iconRight?: LucideIcon; small?: boolean;
}) {
  const s = useStyles();
  const { c, dark } = useTheme();
  const palette = {
    primary: { bg: c.action, fg: "#FFFFFF", border: c.action }, positive: { bg: dark ? "#2A8A44" : c.positive, fg: "#FFFFFF", border: dark ? "#2A8A44" : c.positive },
    secondary: { bg: c.surface, fg: c.secondary, border: c.line }, danger: { bg: c.dangerSoft, fg: c.danger, border: c.dangerLine },
    outline: { bg: "transparent", fg: c.accent, border: c.accentLine }, link: { bg: "transparent", fg: c.accent, border: "transparent" },
  }[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }} onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.button, small && s.buttonSmall, { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled || busy ? 0.6 : pressed ? 0.8 : 1 }]}>
      {busy ? <ActivityIndicator color={palette.fg} /> : <>
        {Icon ? <Icon size={small ? 15 : 18} color={palette.fg} /> : null}
        <Text style={[s.buttonText, small && { fontSize: 13 }, { color: palette.fg }]}>{label}</Text>
        {IconRight ? <IconRight size={16} color={palette.fg} /> : null}
      </>}
    </Pressable>
  );
}

export function IconButton({ icon: Icon, label, onPress, boxed }: { icon: LucideIcon; label: string; onPress: () => void; boxed?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.iconButton, boxed && s.iconBoxed, pressed && { backgroundColor: c.soft }]}>
      <Icon size={boxed ? 18 : 20} color={c.secondary} />
    </Pressable>
  );
}

export function Panel({ children, style, flush }: { children: ReactNode; style?: StyleProp<ViewStyle>; flush?: boolean }) {
  const s = useStyles();
  return <View style={[s.panel, !flush && { padding: 20 }, style]}>{children}</View>;
}

/** PanelHeading de la web: icono en recuadro, título, descripción y un dato a la derecha. */
export function PanelHeading({ title, description, icon: Icon, children }: { title: string; description?: string; icon?: LucideIcon; children?: ReactNode }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.heading}>
      {Icon ? <View style={s.statIcon}><Icon size={20} color={c.accent} strokeWidth={1.8} /></View> : null}
      <View style={{ flex: 1 }}><Text style={s.sectionTitle}>{title}</Text>{description ? <Text style={[s.small, { marginTop: 4 }]}>{description}</Text> : null}</View>
      {children}
    </View>
  );
}

export function SectionTitle({ children, icon: Icon, right }: { children: string; icon?: LucideIcon; right?: ReactNode }) {
  const s = useStyles();
  const { c } = useTheme();
  return <View style={s.sectionRow}><View style={s.sectionLeft}>{Icon ? <Icon size={18} color={c.accent} /> : null}<Text style={[s.sectionTitle, { flexShrink: 1 }]}>{children}</Text></View>{right}</View>;
}

/** `action` va a la derecha del título en pantalla ancha y debajo en el teléfono. */
export function PageTitle({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  const s = useStyles();
  const { wide } = useLayout();
  if (action) return <View style={wide ? { flexDirection: "row", alignItems: "center", gap: 16 } : { gap: 16 }}><View style={wide ? { flex: 1 } : undefined}><PageTitle title={title} description={description} /></View><View style={{ alignSelf: wide ? "center" : "flex-start" }}>{action}</View></View>;
  return <View><Text accessibilityRole="header" style={s.pageTitle}>{title}</Text>{description ? <Text style={s.pageText}>{description}</Text> : null}</View>;
}

/** StatCard: `featured` es la tarjeta azul (km-wallet) y `compact` la que va a media columna. */
export function StatCard({ title, value, icon: Icon, featured, compact }: { title: string; value: string; icon: LucideIcon; featured?: boolean; compact?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const { wide } = useLayout();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // Como --km-stat-value-scale en la web: la cifra se achica para caber completa, nunca se corta.
  const largest = compact ? 24 : 30;
  const fontSize = size ? Math.max(12, Math.min(largest, (size.width - (wide && !compact ? 96 : 42)) / Math.max(1, value.length * 0.62))) : largest;
  return (
    <View style={[s.panel, s.stat, compact && s.statCompact, wide && (compact ? s.statCompactWide : s.statWide), featured && { borderColor: "transparent", backgroundColor: c.action }]}
      onLayout={(event) => setSize(event.nativeEvent.layout)}>
      {featured && size ? (
        <Svg width={size.width} height={size.height} style={{ position: "absolute", left: 0, top: 0 }}>
          <Defs><LinearGradient id="wallet" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#006BE0" /><Stop offset="1" stopColor="#005CC4" /></LinearGradient></Defs>
          <Rect width={size.width} height={size.height} rx={17} fill="url(#wallet)" />
          <Circle cx={size.width - 75} cy={size.height - 30} r={115} fill="none" stroke="#FFFFFF" strokeOpacity={0.08} />
        </Svg>
      ) : null}
      {!compact ? <View style={[s.statIcon, featured && { backgroundColor: "rgba(255,255,255,0.14)" }]}><Icon size={21} color={featured ? "#FFFFFF" : c.accent} strokeWidth={1.7} /></View> : null}
      <View style={wide && !compact ? { flex: 1 } : { width: "100%" }}>
        <Text style={[s.statLabel, featured && { color: "#FFFFFF" }]}>{title}</Text>
        <Text style={[s.statValue, { fontSize, lineHeight: fontSize * 1.2, letterSpacing: fontSize * -0.035 }, featured && { color: "#FFFFFF" }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      </View>
    </View>
  );
}

// Mismos tonos que src/components/ui/status-badge.tsx; los que no están van en gris.
const badgeTone: Record<string, "accent" | "warning" | "positive" | "danger"> = {
  pending: "accent", active: "accent", documents_requested: "warning", partial: "warning", approved: "positive", paid: "positive", paid_off: "positive", registered: "positive", rejected: "danger", overdue: "danger",
};
export function StatusBadge({ status, label }: { status: string; label: string }) {
  const s = useStyles();
  const { c } = useTheme();
  const tone = badgeTone[status];
  const [bg, fg, line] = tone ? [c[`${tone}Soft`], c[tone], c[`${tone}Line`]] : [c.soft, c.secondary, c.line];
  return <View style={[s.badge, { backgroundColor: bg, borderColor: line }]}><View style={[s.badgeDot, { backgroundColor: fg }]} /><Text style={[s.badgeText, { color: fg }]}>{label}</Text></View>;
}

/** Foto del cliente o sus iniciales si no tiene (o si no se pudo cargar). */
export function Avatar({ name, photo, large }: { name: string; photo?: FileSource; large?: boolean }) {
  const s = useStyles();
  const [failed, setFailed] = useState<string | null>(null);
  const size = large ? { width: 64, height: 64, borderRadius: 32 } : null;
  return (
    <View style={[s.avatar, size]}>
      {photo && failed !== photo.uri ? <Image source={photo} style={{ width: "100%", height: "100%" }} resizeMode="cover" onError={() => setFailed(photo.uri)} /> : <Text style={[s.avatarText, large && { fontSize: 20 }]}>{initials(name)}</Text>}
    </View>
  );
}
export function CustomerLabel({ name, photo }: { name: string; photo?: FileSource }) {
  const s = useStyles();
  return <View style={s.customer}><Avatar name={name} photo={photo} /><Text style={s.customerName}>{name}</Text></View>;
}

/** Etiqueta con borde y fondo de un tono (riesgo, cliente nuevo). */
export function Tag({ label, tone }: { label: string; tone: "accent" | "warning" | "positive" | "danger" | "neutral" }) {
  const s = useStyles();
  const { c } = useTheme();
  const [bg, fg, line] = tone === "neutral" ? [c.soft, c.secondary, c.line] : [c[`${tone}Soft`], c[tone], c[`${tone}Line`]];
  return <View style={[s.badge, { backgroundColor: bg, borderColor: line, alignSelf: "flex-start" }]}><Text style={[s.badgeText, { fontWeight: "700", color: fg }]}>{label}</Text></View>;
}

/** Lista desplegable: el campo muestra la opción elegida y las demás salen en una ventana. */
export function Select({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value)?.label ?? options[0]?.label ?? "";
  return (
    <View>
      <Text style={s.selectLabel}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${current}`} onPress={() => setOpen(true)} style={s.select}><Text style={s.selectText} numberOfLines={1}>{current}</Text><ChevronDown size={17} color={c.muted} /></Pressable>
      {open ? (
        <Modal transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent navigationBarTranslucent>
          <Pressable style={s.selectBackdrop} onPress={() => setOpen(false)}>
            <ScrollView style={s.options} contentContainerStyle={{ padding: 8 }}>
              {options.map((option) => {
                const active = option.value === value;
                return <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { setOpen(false); onChange(option.value); }} style={[s.option, active && { backgroundColor: c.accentSoft }]}><Text style={[s.optionText, active && { color: c.accent, fontWeight: "600" }]}>{option.label}</Text></Pressable>;
              })}
            </ScrollView>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const link = (label: string, disabled: boolean, next: number) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={() => onPage(next)} style={{ minHeight: 44, justifyContent: "center" }}><Text style={[s.link, disabled && { color: c.muted }]}>{label}</Text></Pressable>
  );
  return <View style={s.pager}>{link("Anterior", page <= 1, page - 1)}<Text style={s.small}>Página {page} de {pages}</Text>{link("Siguiente", page >= pages, page + 1)}</View>;
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  const s = useStyles();
  const { c } = useTheme();
  return <View style={s.empty}><View style={s.emptyIcon}><Inbox size={25} color={c.accent} strokeWidth={1.6} /></View><Text style={s.emptyTitle}>{title}</Text><Text style={s.emptyText}>{description}</Text></View>;
}

export function Notice({ text, tone = "warning" }: { text: string; tone?: "warning" | "danger" | "positive" }) {
  const s = useStyles();
  const { c } = useTheme();
  return <View accessibilityRole="alert" style={[s.notice, { backgroundColor: c[`${tone}Soft`], borderColor: c[`${tone}Line`] }]}><Text style={{ color: c[tone], fontSize: 14, lineHeight: 22 }}>{text}</Text></View>;
}

export function Progress({ percent, color, height = 8, label }: { percent: number; color?: string; height?: number; label: string }) {
  const { c } = useTheme();
  const value = Math.max(0, Math.min(100, percent));
  return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }} style={{ height, borderRadius: height, backgroundColor: c.soft, overflow: "hidden" }}><View style={{ height, borderRadius: height, width: `${value}%`, backgroundColor: color ?? c.action }} /></View>;
}

/** Fila «texto ........ valor» de los paneles de la web. */
export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const s = useStyles();
  return <View style={s.line}><Text style={[s.small, { flexShrink: 1 }, strong && s.lineStrong]}>{label}</Text><Text style={[s.lineValue, strong && { fontSize: 14 }]}>{value}</Text></View>;
}
/** Par título/valor apilado (dt/dd). */
export function Field({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  const s = useStyles();
  return <View><Text style={s.small}>{label}</Text><Text selectable style={[s.fieldValue, mono && { fontFamily: "monospace" }]}>{value || "No registrado"}</Text></View>;
}

export function Input({ label, style, right, ...props }: TextInputProps & { label?: string; right?: ReactNode; style?: StyleProp<TextStyle> }) {
  const s = useStyles();
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View>
      {label ? <Text style={s.inputLabel}>{label}</Text> : null}
      <View>
        <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...props} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          style={[s.input, focus && { borderColor: c.accent }, right ? { paddingRight: 48 } : null, style]} />
        {right ? <View style={s.inputRight}>{right}</View> : null}
      </View>
    </View>
  );
}

export const useStyles = themed((c) => ({
  button: { minHeight: 44, borderRadius: 999, borderWidth: 1, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingVertical: 10 },
  buttonSmall: { minHeight: 40, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  buttonText: { fontSize: 14, fontWeight: "600" },
  iconButton: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  iconBoxed: { borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, borderRadius: 16 },
  panel: { borderWidth: 1, borderColor: c.line, borderRadius: 18, backgroundColor: c.surface, overflow: "hidden" },
  heading: { flexDirection: "row", alignItems: "center", gap: 12, padding: 20, borderBottomWidth: 1, borderBottomColor: c.line },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sectionLeft: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  sectionTitle: { fontSize: 15, lineHeight: 22, fontWeight: "700", color: c.ink },
  pageTitle: { fontSize: 26, lineHeight: 32, fontWeight: "700", letterSpacing: -0.8, color: c.ink },
  pageText: { marginTop: 8, fontSize: 14, lineHeight: 22, color: c.muted },
  stat: { minHeight: 124, padding: 20, gap: 14, alignItems: "flex-start" },
  statCompact: { flex: 1, minHeight: 108 },
  // Con más ancho el icono va al lado de la cifra: la tarjeta ocupa menos alto.
  statWide: { minHeight: 92, flexDirection: "row", alignItems: "center" },
  statCompactWide: { minHeight: 88, paddingVertical: 16 },
  statIcon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft },
  statLabel: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: c.muted },
  statValue: { marginTop: 8, fontSize: 30, lineHeight: 36, fontWeight: "600", letterSpacing: -1, color: c.ink, fontVariant: ["tabular-nums"] },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 1 },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 11, fontWeight: "600", flexShrink: 1 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: c.accentSoft },
  avatarText: { fontSize: 11, fontWeight: "700", color: c.accent },
  customer: { flexDirection: "row", alignItems: "center", gap: 12 },
  customerName: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: "600", color: c.ink },
  empty: { alignItems: "center", paddingHorizontal: 20, paddingVertical: 44 },
  emptyIcon: { width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft },
  emptyTitle: { marginTop: 20, fontSize: 16, fontWeight: "700", color: c.ink, textAlign: "center" },
  emptyText: { marginTop: 8, fontSize: 14, lineHeight: 22, color: c.muted, textAlign: "center" },
  notice: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12 },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  lineStrong: { color: c.ink, fontWeight: "600" },
  lineValue: { fontSize: 13, lineHeight: 19, fontWeight: "700", color: c.ink, textAlign: "right", fontVariant: ["tabular-nums"] },
  fieldValue: { marginTop: 4, fontSize: 14, lineHeight: 21, color: c.secondary },
  inputLabel: { fontSize: 14, fontWeight: "500", color: c.secondary, marginBottom: 6 },
  input: { minHeight: 46, borderWidth: 1, borderColor: c.field, borderRadius: 12, backgroundColor: c.surface, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.ink },
  inputRight: { position: "absolute", right: 0, top: 0, bottom: 0, justifyContent: "center" },
  selectLabel: { fontSize: 13, fontWeight: "600", color: c.secondary, marginBottom: 8 },
  select: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: c.field, borderRadius: 12, backgroundColor: c.surface, paddingHorizontal: 12 },
  selectText: { flex: 1, fontSize: 16, color: c.ink },
  selectBackdrop: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(5,15,32,0.42)" },
  options: { flexGrow: 0, maxHeight: "70%", width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 24, backgroundColor: c.surface },
  option: { minHeight: 48, justifyContent: "center", borderRadius: 16, paddingHorizontal: 16 },
  optionText: { fontSize: 15, color: c.ink },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 20, paddingVertical: 6 },
  link: { fontSize: 13, fontWeight: "600", color: c.accent },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
}));
