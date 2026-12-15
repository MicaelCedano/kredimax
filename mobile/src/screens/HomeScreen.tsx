import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { ApiError, fetchSummary, type Summary } from "../api";
import { dateOnly, dateTime, money } from "../format";
import { colors } from "../theme";
import { Card, Notice } from "../ui";
import { EarningsCard } from "./EarningsCard";

let cache: Summary | null = null;
let generation = 0; // sube al cerrar sesión: una respuesta que llega tarde no debe volver a llenar el caché
export function clearHomeCache() { cache = null; generation += 1; }

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return <View style={s.stat}><Text style={s.statLabel}>{label}</Text><Text style={[s.statValue, tone === "bad" && { color: colors.danger }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text></View>;
}

export function HomeScreen({ name, onLogout, wide }: { name: string; onLogout: () => void; wide?: boolean }) {
  const [data, setData] = useState<Summary | null>(cache);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const loading = useRef(false);

  const load = useCallback(async (manual = false) => {
    if (loading.current) return;
    loading.current = true;
    if (manual) setRefreshing(true);
    const started = generation;
    try {
      const fresh = await fetchSummary();
      if (started !== generation) return;
      cache = fresh; setData(fresh); setError(null);
    }
    catch (e) { setError(e instanceof ApiError ? (e.status === 403 ? "Tu rol no tiene acceso al resumen." : e.message) : "No se pudo cargar el resumen."); }
    finally { loading.current = false; setRefreshing(false); }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(), 60000);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") load(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [load]);

  const late = data?.overdueClients;
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={s.header}>
        <View style={{ flex: 1 }}><Text style={s.title}>Inicio</Text><Text style={s.sub}>{name}</Text></View>
        <Pressable onPress={onLogout} hitSlop={12}><Text style={s.logout}>Salir</Text></Pressable>
      </View>
      {data === null && !error ? <ActivityIndicator style={{ marginTop: 48 }} color={colors.accent} size="large" /> : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[colors.accent]} />}>
          {error ? <Notice tone="bad" text={error} /> : null}
          {data ? (
            <View style={wide ? { flexDirection: "row", gap: 12, alignItems: "flex-start" } : undefined}>
              <View style={wide ? { flex: 1 } : undefined}>
              <Card title="Ganancias">
                <EarningsCard invested={data.invested} earnings={data.earnings} />
              </Card>
              <Card title="Cartera">
                <View style={s.statsRow}>
                  <Stat label="Por cobrar" value={money(data.activeBalance)} />
                  <Stat label="Vencido" value={money(data.overdueBalance)} tone={data.overdueBalance > 0 ? "bad" : undefined} />
                </View>
                <View style={[s.statsRow, { marginTop: 12 }]}>
                  <Stat label="Cobrado en total" value={money(data.received)} />
                  <Stat label="% de cobro" value={`${Math.round(data.collectionRate)}%`} />
                </View>
                <View style={[s.statsRow, { marginTop: 12 }]}>
                  <Stat label="Clientes" value={String(data.customers)} />
                  <Stat label="Financiamientos activos" value={String(data.activeLoans)} />
                </View>
              </Card>
              <Card title="Clientes atrasados">
                {late && late.total > 0 ? (
                  <View style={s.statsRow}>
                    <Stat label="1 cuota" value={String(late.one)} />
                    <Stat label="2 cuotas" value={String(late.two)} />
                    <Stat label="3 o más" value={String(late.threePlus)} tone="bad" />
                  </View>
                ) : <Text style={s.empty}>Nadie está atrasado. 🎉</Text>}
              </Card>
              </View>
              <View style={wide ? { flex: 1 } : undefined}>
              <Card title="Próximos cobros · 7 días">
                {data.upcoming.length ? data.upcoming.map((row, index) => (
                  <View key={`${row.dueDate}-${index}`} style={[s.item, index > 0 && s.itemBorder]}>
                    <View style={{ flex: 1 }}><Text style={s.itemTitle} numberOfLines={1}>{row.customer}</Text><Text style={s.itemSub} numberOfLines={1}>{row.device} · {dateOnly(row.dueDate)}</Text></View>
                    <Text style={s.itemAmount}>{money(row.amount)}</Text>
                  </View>
                )) : <Text style={s.empty}>No hay cuotas que venzan esta semana.</Text>}
              </Card>
              <Card title="Actividad reciente">
                {data.recent.length ? data.recent.map((row, index) => (
                  <View key={`${row.date}-${index}`} style={[s.item, index > 0 && s.itemBorder]}>
                    <View style={{ flex: 1 }}><Text style={s.itemTitle} numberOfLines={1}>{row.title}</Text><Text style={s.itemSub} numberOfLines={2}>{row.detail}</Text><Text style={s.itemMeta}>{dateTime(row.date)}</Text></View>
                    {row.amount !== null ? <Text style={[s.itemAmount, { color: colors.positive }]}>{money(row.amount)}</Text> : null}
                  </View>
                )) : <Text style={s.empty}>Todavía no hay actividad.</Text>}
              </Card>
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: colors.navy, paddingTop: 52, paddingBottom: 16, paddingHorizontal: 16, flexDirection: "row", alignItems: "center" },
  title: { color: "#fff", fontSize: 22, fontWeight: "800" },
  sub: { color: "#BFD3F2", fontSize: 13, marginTop: 2 },
  logout: { color: "#fff", fontSize: 15, fontWeight: "700" },
  statsRow: { flexDirection: "row", gap: 12 },
  stat: { flex: 1 },
  statLabel: { fontSize: 12, color: colors.muted },
  statValue: { fontSize: 17, fontWeight: "800", color: colors.ink, marginTop: 2 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  itemBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  itemTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
  itemSub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  itemMeta: { fontSize: 11, color: colors.muted, marginTop: 2 },
  itemAmount: { fontSize: 15, fontWeight: "800", color: colors.ink },
  empty: { fontSize: 14, color: colors.muted },
});
