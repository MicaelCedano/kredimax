import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { ApiError, changePassword, clearToken, getToken, loadSummary, login, logout, type Loan, type Summary } from "./src/api";

const c = {
  canvas: "#F5F5F7", surface: "#FFFFFF", ink: "#1D1D1F", secondary: "#515156", muted: "#6E6E73", line: "#E5E5EA",
  accent: "#006BE0", accentSoft: "#EAF3FF", navy: "#12294B", positive: "#217A38", warning: "#955400", warningSoft: "#FFF6E8", danger: "#C52C24",
};
const money = (v: number) => `RD$ ${v.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const day = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${months[m - 1]} ${y}`; };
const methods: Record<string, string> = { cash: "Efectivo", bank_transfer: "Transferencia", card: "Tarjeta", other: "Otro", unspecified: "Pago" };
const stateLabel = { paid: "Pagada", overdue: "Atrasada", partial: "Parcial", pending: "Pendiente" } as const;
const stateColor = { paid: c.positive, overdue: c.danger, partial: c.warning, pending: c.muted } as const;
function cedulaMask(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11);
  return d.length > 10 ? `${d.slice(0, 3)}-${d.slice(3, 10)}-${d.slice(10)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
}

type Screen = "loading" | "login" | "password" | "home";

export default function App() {
  const [screen, setScreen] = useState<Screen>("loading");
  const [first, setFirst] = useState(false);

  useEffect(() => {
    getToken().then((token) => setScreen(token ? "home" : "login"));
  }, []);

  const signOut = useCallback(async () => { await logout(); setScreen("login"); }, []);

  return <View style={s.root}>
    <StatusBar style="dark" />
    {screen === "loading" && <View style={s.center}><ActivityIndicator color={c.accent} size="large" /></View>}
    {screen === "login" && <Login onDone={(mustChange) => { setFirst(mustChange); setScreen(mustChange ? "password" : "home"); }} />}
    {screen === "password" && <Password first={first} onDone={() => setScreen("home")} onCancel={first ? signOut : () => setScreen("home")} />}
    {screen === "home" && <Home onExpired={async () => { await clearToken(); setScreen("login"); }} onSignOut={signOut} onChangePassword={() => { setFirst(false); setScreen("password"); }} onMustChange={() => { setFirst(true); setScreen("password"); }} />}
  </View>;
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const { label, ...rest } = props;
  return <View style={{ marginTop: 14 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput {...rest} placeholderTextColor={c.muted} style={s.input} />
  </View>;
}

function Button({ title, onPress, busy }: { title: string; onPress: () => void; busy?: boolean }) {
  return <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [s.button, (pressed || busy) && { opacity: 0.7 }]} accessibilityRole="button">
    {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{title}</Text>}
  </Pressable>;
}

function Card({ children }: { children: React.ReactNode }) { return <View style={s.card}>{children}</View>; }

function Login({ onDone }: { onDone: (mustChange: boolean) => void }) {
  const [cedula, setCedula] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError(""); setBusy(true);
    try { onDone((await login(cedula, password)).mustChange); }
    catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo entrar."); }
    finally { setBusy(false); }
  };
  return <KeyboardAvoidingView style={s.center} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={s.formWrap} keyboardShouldPersistTaps="handled">
      <View style={s.card}>
        <Text style={s.brand}>Kredi<Text style={{ color: c.accent }}>MAX</Text></Text>
        <Text style={s.title}>Mi cuenta</Text>
        <Text style={s.muted}>Consulta tu balance y tus pagos.</Text>
        <Field label="Cédula" value={cedula} onChangeText={(v) => setCedula(cedulaMask(v))} keyboardType="number-pad" placeholder="000-0000000-0" autoComplete="username" maxLength={13} />
        <Field label="Clave" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" maxLength={128} onSubmitEditing={submit} />
        <Text style={[s.muted, { marginTop: 10, fontSize: 12 }]}>Si es tu primera vez, tu clave son los últimos 4 dígitos de tu cédula.</Text>
        {!!error && <Text style={s.error}>{error}</Text>}
        <Button title="Entrar" onPress={submit} busy={busy} />
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function Password({ first, onDone, onCancel }: { first: boolean; onDone: () => void; onCancel: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (next !== confirm) { setError("Las claves nuevas no coinciden."); return; }
    setError(""); setBusy(true);
    try { await changePassword(current, next); onDone(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo guardar la clave."); }
    finally { setBusy(false); }
  };
  return <KeyboardAvoidingView style={s.center} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={s.formWrap} keyboardShouldPersistTaps="handled">
      <View style={s.card}>
        <Text style={s.title}>{first ? "Crea tu clave" : "Cambiar clave"}</Text>
        <Text style={s.muted}>{first ? "Por tu seguridad, cambia la clave inicial antes de continuar." : "Elige una clave nueva para tu cuenta."}</Text>
        <Field label={first ? "Clave actual (últimos 4 dígitos de tu cédula)" : "Clave actual"} value={current} onChangeText={setCurrent} secureTextEntry maxLength={128} />
        <Field label="Clave nueva (mínimo 8 caracteres)" value={next} onChangeText={setNext} secureTextEntry maxLength={128} />
        <Field label="Repite la clave nueva" value={confirm} onChangeText={setConfirm} secureTextEntry maxLength={128} onSubmitEditing={submit} />
        {!!error && <Text style={s.error}>{error}</Text>}
        <Button title="Guardar clave" onPress={submit} busy={busy} />
        <Pressable onPress={onCancel} style={{ padding: 14 }}><Text style={{ color: c.accent, textAlign: "center", fontWeight: "600" }}>{first ? "Salir" : "Volver"}</Text></Pressable>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function Home({ onExpired, onSignOut, onChangePassword, onMustChange }: { onExpired: () => void; onSignOut: () => void; onChangePassword: () => void; onMustChange: () => void }) {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { setData(await loadSummary()); setError(""); }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) return onExpired();
      if (e instanceof ApiError && e.reason === "must-change") return onMustChange();
      setError(e instanceof ApiError ? e.message : "No pudimos cargar tu información.");
    }
  }, [onExpired, onMustChange]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <View style={s.center}>
    {error ? <View style={[s.card, { margin: 20 }]}><Text style={s.title}>No pudimos cargar tu información</Text><Text style={s.muted}>{error}</Text><Button title="Reintentar" onPress={load} /></View> : <ActivityIndicator color={c.accent} size="large" />}
  </View>;

  const first = data.name.trim().split(/\s+/)[0];
  return <ScrollView
    contentContainerStyle={{ padding: 16, paddingTop: 56, paddingBottom: 40 }}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
    <View style={s.rowBetween}>
      <Text style={s.hello}>Hola, {first}</Text>
      <View style={{ flexDirection: "row", gap: 16 }}>
        <Pressable onPress={onChangePassword}><Text style={s.link}>Clave</Text></Pressable>
        <Pressable onPress={onSignOut}><Text style={s.link}>Salir</Text></Pressable>
      </View>
    </View>
    {!!error && <Text style={s.error}>{error}</Text>}

    <Card>
      <Text style={s.muted}>Balance pendiente</Text>
      <Text style={s.big}>{money(data.remaining)}</Text>
      {data.next && <Text style={[s.muted, { marginTop: 10, color: c.secondary }]}>Próximo pago: <Text style={{ fontWeight: "700", color: c.ink }}>{money(data.next.amount)}</Text> · {day(data.next.dueDate)}</Text>}
      {!data.loans.length && <Text style={[s.muted, { marginTop: 10 }]}>Todavía no tienes financiamientos activos.</Text>}
      {data.loans.length > 0 && data.remaining <= 0 && <Text style={{ marginTop: 10, color: c.positive }}>¡Estás al día! No tienes saldo pendiente.</Text>}
    </Card>

    {data.overdueCount > 0 && <View style={s.alert}>
      <Text style={{ color: c.warning, lineHeight: 20 }}>Tienes {data.overdueCount} {data.overdueCount === 1 ? "cuota atrasada" : "cuotas atrasadas"} por {money(data.overdueAmount)}. Comunícate con KrediMax para ponerte al día.</Text>
    </View>}

    {data.loans.map((loan) => <LoanCard key={loan.id} loan={loan} />)}

    <Card>
      <Text style={s.section}>Mis pagos</Text>
      {data.payments.length ? data.payments.map((p) => <View key={p.id} style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "600", color: c.ink }}>{day(new Date(p.receivedAt).toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" }))}</Text>
          <Text style={s.small}>{methods[p.method] ?? "Pago"}{p.receipt ? ` · Recibo ${p.receipt}` : ""}</Text>
        </View>
        <Text style={{ fontWeight: "700", color: c.ink }}>{money(p.amount)}</Text>
      </View>) : <Text style={[s.muted, { marginTop: 8 }]}>Aún no tienes pagos registrados.</Text>}
    </Card>
  </ScrollView>;
}

function LoanCard({ loan }: { loan: Loan }) {
  const [open, setOpen] = useState(false);
  const pct = loan.total > 0 ? Math.min(100, Math.round((loan.paid / loan.total) * 100)) : 0;
  return <Card>
    <Text style={s.section}>{loan.device}</Text>
    <Text style={s.small}>{loan.contractNumber ? `Contrato ${loan.contractNumber} · ` : ""}{loan.status === "paid_off" ? "Pagado" : "Activo"}</Text>
    <View style={s.bar}><View style={[s.barFill, { width: `${pct}%` }]} /></View>
    <Text style={s.small}>{loan.paidCount} de {loan.installments.length} cuotas pagadas · Pendiente {money(loan.remaining)}</Text>
    <Pressable onPress={() => setOpen(!open)} style={{ paddingVertical: 12 }}><Text style={s.link}>{open ? "Ocultar cuotas" : "Ver cuotas"}</Text></Pressable>
    {open && loan.installments.map((row) => <View key={row.sequence} style={s.row}>
      <View style={{ flex: 1 }}><Text style={{ fontWeight: "600", color: c.ink }}>Cuota {row.sequence}</Text><Text style={s.small}>{day(row.dueDate)}</Text></View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={{ fontWeight: "600", color: c.ink }}>{money(row.due)}</Text>
        <Text style={{ fontSize: 12, color: stateColor[row.state] }}>{stateLabel[row.state]}{row.state === "partial" ? ` · falta ${money(row.remaining)}` : ""}</Text>
      </View>
    </View>)}
  </Card>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.canvas },
  center: { flex: 1, justifyContent: "center", backgroundColor: c.canvas },
  formWrap: { flexGrow: 1, justifyContent: "center", padding: 20 },
  card: { backgroundColor: c.surface, borderRadius: 16, padding: 20, marginTop: 14, borderWidth: 1, borderColor: c.line },
  brand: { fontSize: 30, fontWeight: "800", color: c.navy, textAlign: "center" },
  title: { fontSize: 22, fontWeight: "700", color: c.ink, marginTop: 8 },
  muted: { fontSize: 14, color: c.muted, marginTop: 4 },
  label: { fontSize: 14, fontWeight: "500", color: c.secondary },
  input: { marginTop: 6, borderWidth: 1, borderColor: "#C9C9CF", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: c.ink, backgroundColor: "#fff" },
  button: { marginTop: 18, backgroundColor: c.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  error: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: c.warningSoft, color: c.warning },
  hello: { fontSize: 22, fontWeight: "700", color: c.ink },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  link: { color: c.accent, fontWeight: "600", fontSize: 15 },
  big: { fontSize: 36, fontWeight: "800", color: c.ink, marginTop: 4 },
  alert: { marginTop: 14, padding: 14, borderRadius: 12, backgroundColor: c.warningSoft, borderWidth: 1, borderColor: "#F0D9B5" },
  section: { fontSize: 17, fontWeight: "700", color: c.ink },
  small: { fontSize: 12, color: c.muted, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 11, borderTopWidth: 1, borderTopColor: c.line, marginTop: 4 },
  bar: { height: 8, borderRadius: 4, backgroundColor: c.line, marginTop: 14, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4, backgroundColor: c.accent },
});
