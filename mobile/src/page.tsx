import { useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dateOnly } from "./format";
import { ArrowLeft, CalendarDays, ChevronDown, X } from "./icons";
import { useBottomSpace } from "./layout";
import { themed, useTheme } from "./theme";
import { Button, IconButton, Notice, PageTitle, useStyles as useUi } from "./ui";

/** Marco de una sección o ficha: título, carga, error, deslizar para actualizar y espacio para la barra de abajo. */
export function Page({ title, description, action, onBack, error, busy, loaded, onReload, children }: {
  title: string; description?: string; action?: ReactNode; onBack?: () => void; error?: string | null; busy?: boolean; loaded?: boolean; onReload?: () => void; children: ReactNode;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = useBottomSpace(Boolean(onBack));
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={insets.top + 64}>
      <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: onBack ? 16 : 24, paddingBottom: bottom }]} keyboardShouldPersistTaps="handled"
        refreshControl={onReload ? <RefreshControl refreshing={Boolean(busy && loaded)} onRefresh={onReload} colors={[c.action]} progressBackgroundColor={c.surface} /> : undefined}>
        {onBack ? <Pressable accessibilityRole="button" onPress={onBack} hitSlop={12} style={s.back}><ArrowLeft size={15} color={c.accent} /><Text style={s.link}>Volver</Text></Pressable> : null}
        <PageTitle title={title} description={description} action={action} />
        {error ? <><Notice text={error} />{!loaded && onReload ? <Button label="Reintentar" onPress={onReload} /> : null}</> : null}
        {busy && !loaded ? <ActivityIndicator style={{ marginTop: 32 }} color={c.accent} size="large" /> : null}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Ventana desde abajo para un formulario. */
export function FormSheet({ title, onClose, busy, children }: { title: string; onClose: () => void; busy?: boolean; children: ReactNode }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const close = busy ? () => undefined : onClose;
  return (
    <Modal transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={s.backdrop} behavior="padding">
        <Pressable accessibilityLabel="Cerrar" style={{ flex: 1, minHeight: insets.top + 24 }} onPress={close} />
        <View style={s.sheet}>
          <View style={s.sheetTop}><Text accessibilityRole="header" style={s.sheetTitle}>{title}</Text><IconButton icon={X} label="Cerrar" onPress={close} /></View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 16, paddingHorizontal: 20, paddingBottom: 20 + insets.bottom }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const pad = (value: number) => String(value).padStart(2, "0");

/** Fecha AAAA-MM-DD elegida en un calendario. Con `clearable` puede quedar vacía. */
export function DateField({ label, value, today, onChange, clearable }: { label: string; value: string; today: string; onChange: (value: string) => void; clearable?: boolean }) {
  const s = useStyles();
  const ui = useUi();
  const { c } = useTheme();
  const [month, setMonth] = useState<{ year: number; index: number } | null>(null);
  const open = () => { const base = value || today; setMonth({ year: Number(base.slice(0, 4)), index: Number(base.slice(5, 7)) - 1 }); };
  const move = (step: number) => setMonth((current) => { if (!current) return null; const date = new Date(Date.UTC(current.year, current.index + step, 1)); return { year: date.getUTCFullYear(), index: date.getUTCMonth() }; });
  const pick = (next: string) => { setMonth(null); onChange(next); };
  const blanks = month ? (new Date(Date.UTC(month.year, month.index, 1)).getUTCDay() + 6) % 7 : 0; // la semana empieza en lunes
  const total = month ? new Date(Date.UTC(month.year, month.index + 1, 0)).getUTCDate() : 0;
  return (
    <View style={{ flex: 1 }}>
      <Text style={ui.selectLabel}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ? dateOnly(value) : "sin fecha"}`} onPress={open} style={ui.select}><Text style={[ui.selectText, !value && { color: c.muted }]} numberOfLines={1}>{value ? dateOnly(value) : "Elegir"}</Text><CalendarDays size={17} color={c.muted} /></Pressable>
      {month ? (
        <Modal transparent animationType="fade" onRequestClose={() => setMonth(null)} statusBarTranslucent navigationBarTranslucent>
          <Pressable style={ui.selectBackdrop} onPress={() => setMonth(null)}>
            <Pressable style={s.calendar}>
              <View style={s.sheetTop}>
                <Pressable accessibilityRole="button" accessibilityLabel="Mes anterior" onPress={() => move(-1)} style={s.arrow}><View style={{ transform: [{ rotate: "90deg" }] }}><ChevronDown size={20} color={c.secondary} /></View></Pressable>
                <Text style={s.month}>{months[month.index]} {month.year}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Mes siguiente" onPress={() => move(1)} style={s.arrow}><View style={{ transform: [{ rotate: "-90deg" }] }}><ChevronDown size={20} color={c.secondary} /></View></Pressable>
              </View>
              <View style={s.grid}>
                {["L", "M", "M", "J", "V", "S", "D"].map((day, index) => <View key={index} style={s.day}><Text style={s.weekday}>{day}</Text></View>)}
                {Array.from({ length: blanks }, (_, index) => <View key={`b${index}`} style={s.day} />)}
                {Array.from({ length: total }, (_, index) => {
                  const date = `${month.year}-${pad(month.index + 1)}-${pad(index + 1)}`;
                  const active = date === value;
                  return <Pressable key={date} accessibilityRole="button" accessibilityLabel={dateOnly(date)} accessibilityState={{ selected: active }} onPress={() => pick(date)} style={s.day}><View style={[s.dayDot, active && { backgroundColor: c.action }]}><Text maxFontSizeMultiplier={1.3} style={[s.dayText, date === today && { color: c.accent, fontWeight: "700" }, active && { color: "#FFFFFF" }]}>{index + 1}</Text></View></Pressable>;
                })}
              </View>
              {clearable && value ? <Button kind="link" label="Quitar fecha" onPress={() => pick("")} /> : null}
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

/** Botón que prepara un archivo y abre el menú para compartirlo. */
export function ShareButton({ label, run, kind = "secondary" }: { label: string; run: () => Promise<void>; kind?: "primary" | "secondary" }) {
  const [busy, setBusy] = useState(false);
  async function press() {
    setBusy(true);
    try { await run(); } catch { Alert.alert("No se pudo preparar el archivo", "Revisa tu internet o tus permisos e inténtalo otra vez."); } finally { setBusy(false); }
  }
  return <Button kind={kind} label={label} busy={busy} onPress={press} />;
}

/** Opciones en fila; la elegida va resaltada. */
export function Chips<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.chips}>
      {options.map((option) => {
        const active = option.value === value;
        return <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => onChange(option.value)} style={[s.chip, active && { borderColor: c.accent, backgroundColor: c.accentSoft }]}><Text style={[s.chipText, active && { color: c.accent }]}>{option.label}</Text></Pressable>;
      })}
    </View>
  );
}

/** Cifras de un período en tarjetas de dos columnas, o de cuatro con `four` si la sección ocupa toda la pantalla ancha. */
export function Metrics({ items, four }: { items: [label: string, value: string][]; four?: boolean }) {
  const s = useStyles();
  return <View style={s.metrics}>{items.map(([label, value]) => <View key={label} style={[s.metric, four && { flexBasis: "22%" }]}><Text style={s.small}>{label}</Text><Text style={s.metricValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text></View>)}</View>;
}

export const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.canvas },
  content: { padding: 16, gap: 20 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  link: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: c.accent },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", minHeight: 32 },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  text: { fontSize: 14, lineHeight: 21, color: c.secondary },
  strong: { fontSize: 14, lineHeight: 21, fontWeight: "600", color: c.ink },
  amount: { fontSize: 18, lineHeight: 26, fontWeight: "700", color: c.ink, fontVariant: ["tabular-nums"] },
  row: { padding: 20, gap: 12 },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  between: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  filters: { padding: 16, gap: 14 },
  two: { flexDirection: "row", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, paddingHorizontal: 14 },
  chipText: { fontSize: 14, fontWeight: "600", color: c.secondary },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  metric: { flexGrow: 1, flexBasis: "46%", padding: 16, borderWidth: 1, borderColor: c.line, borderRadius: 18, backgroundColor: c.surface },
  metricValue: { marginTop: 6, fontSize: 18, lineHeight: 26, fontWeight: "700", color: c.ink, fontVariant: ["tabular-nums"] },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(5,15,32,0.42)" },
  sheet: { flexShrink: 1, width: "100%", maxWidth: 600, alignSelf: "center", borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: c.surface },
  sheetTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 20, paddingRight: 8, paddingVertical: 8 },
  sheetTitle: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "700", color: c.ink },
  calendar: { width: "100%", maxWidth: 380, alignSelf: "center", borderRadius: 24, backgroundColor: c.surface, padding: 12 },
  month: { fontSize: 16, fontWeight: "700", color: c.ink },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  day: { width: "14.28%", height: 44, alignItems: "center", justifyContent: "center" },
  dayDot: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  dayText: { fontSize: 15, color: c.ink },
  weekday: { fontSize: 12, fontWeight: "600", color: c.muted },
}));
