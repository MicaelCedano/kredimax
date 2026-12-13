import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import type { ReactNode } from "react";
import { colors } from "./theme";

export function Button({ label, onPress, kind = "primary", disabled, busy }: { label: string; onPress: () => void; kind?: "primary" | "positive" | "danger" | "ghost"; disabled?: boolean; busy?: boolean }) {
  const palette = {
    primary: { bg: colors.accent, fg: "#fff", border: colors.accent }, positive: { bg: colors.positive, fg: "#fff", border: colors.positive },
    danger: { bg: colors.surface, fg: colors.danger, border: colors.danger }, ghost: { bg: "transparent", fg: colors.accent, border: "transparent" },
  }[kind];
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [styles.button, { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }]}>
      {busy ? <ActivityIndicator color={palette.fg} /> : <Text style={[styles.buttonText, { color: palette.fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Card({ title, children, style }: { title?: string; children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{title ? <Text style={styles.cardTitle}>{title}</Text> : null}{children}</View>;
}

export function Row({ label, value, strong }: { label: string; value: string | null | undefined; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, strong && { fontWeight: "800" }]} selectable>{value || "—"}</Text>
    </View>
  );
}

export function Pill({ text, tone }: { text: string; tone: "ok" | "warn" | "bad" | "info" }) {
  const palette = { ok: [colors.positiveSoft, colors.positive], warn: [colors.warningSoft, colors.warning], bad: [colors.dangerSoft, colors.danger], info: [colors.accentSoft, colors.accent] }[tone];
  return <View style={[styles.pill, { backgroundColor: palette[0] }]}><Text style={[styles.pillText, { color: palette[1] }]}>{text}</Text></View>;
}

export function Notice({ text, tone = "warn" }: { text: string; tone?: "warn" | "bad" | "ok" }) {
  const palette = { warn: [colors.warningSoft, colors.warning], bad: [colors.dangerSoft, colors.danger], ok: [colors.positiveSoft, colors.positive] }[tone];
  return <View style={[styles.notice, { backgroundColor: palette[0] }]}><Text style={{ color: palette[1], fontSize: 14, lineHeight: 20 }}>{text}</Text></View>;
}

export const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 },
  buttonText: { fontSize: 16, fontWeight: "700" },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: colors.line },
  cardTitle: { fontSize: 13, fontWeight: "800", color: colors.muted, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 10 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, gap: 12 },
  rowLabel: { color: colors.muted, fontSize: 14, flexShrink: 0 },
  rowValue: { color: colors.ink, fontSize: 14, flex: 1, textAlign: "right" },
  pill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: "700" },
  notice: { borderRadius: 12, padding: 12, marginBottom: 12 },
});
