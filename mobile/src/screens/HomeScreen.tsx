import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ApiError, fetchSummary, type Summary } from "../api";
import { count, dateOnly, money, shortDateTime } from "../format";
import { Activity, ArrowRight, Banknote, CircleAlert, ClipboardList, Clock3, CreditCard, Plus, Smartphone, Users, type LucideIcon } from "../icons";
import { Columns, RowGrid, useBottomSpace, useLayout } from "../layout";
import { openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Button, CustomerLabel, EmptyState, Line, Notice, PageTitle, Panel, PanelHeading, Progress, SectionTitle, StatCard } from "../ui";
import { EarningsCard } from "./EarningsCard";
import { LevelsPanel } from "./LevelsPanel";
import { ApplicationRow } from "./ListScreen";

let cache: Summary | null = null;
let generation = 0; // sube al cerrar sesión: una respuesta que llega tarde no debe volver a llenar el caché
export function clearHomeCache() { cache = null; generation += 1; }

/** Mismo contenido y orden que src/components/dashboard/dashboard.tsx en la web. */
export function HomeScreen({ onRequests, onOpenRequest, onCustomers, onCollections, onCompany, onPending }: {
  onRequests: () => void; onOpenRequest: (id: string) => void; onCustomers: () => void; onCollections: () => void; onCompany: (name: string) => void; onPending: (count: number) => void;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const bottom = useBottomSpace();
  const { wide, split } = useLayout();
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
      cache = fresh; setData(fresh); setError(null); onCompany(fresh.company);
      if (fresh.pending) onPending(fresh.pending.count);
    }
    catch (e) { setError(e instanceof ApiError ? (e.status === 403 ? "Tu rol no tiene permiso para consultar el resumen financiero." : e.message) : "No se pudo cargar el resumen."); }
    finally { loading.current = false; setRefreshing(false); }
  }, [onCompany, onPending]);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(), 60000);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") load(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [load]);

  if (data === null && !error) return <View style={s.screen}><ActivityIndicator style={{ marginTop: 48 }} color={c.accent} size="large" /></View>;
  const late = data?.overdueClients;
  // En dos columnas se muestra un número par para no dejar un hueco; el resto está en «Ver las N solicitudes».
  const items = data?.pending?.items ?? [];
  const pending = split && items.length > 2 ? items.slice(0, items.length - items.length % 2) : items;
  const clients = (value: number) => `${count(value)} ${value === 1 ? "cliente" : "clientes"}`;
  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingBottom: bottom }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[c.action]} progressBackgroundColor={c.surface} />}>
      <PageTitle title="Resumen de cartera" description={data ? `${data.company} · ${data.branch}` : undefined}
        action={<Button icon={Plus} label="Nueva solicitud" onPress={() => openWeb("/solicitudes/nueva")} />} />
      {error ? <Notice tone="warning" text={error} /> : null}
      {data ? <>
        {data.pending?.count ? (
          <Panel flush style={{ borderColor: c.accentLine }}>
            <PanelHeading title="Solicitudes por aprobar" description="Por evaluar o esperando documentación." icon={Clock3}><View style={s.pendingCount}><Text style={s.pendingText}>{count(data.pending.count)}</Text></View></PanelHeading>
            <RowGrid line={c.line}>{pending.map((item) => <ApplicationRow key={item.id} item={item} first selected={false} showSeller onOpen={onOpenRequest} />)}</RowGrid>
            {data.pending.count > pending.length ? <Pressable accessibilityRole="button" onPress={onRequests} style={s.allPending}><Text style={s.link}>Ver las {count(data.pending.count)} solicitudes</Text><ArrowRight size={14} color={c.accent} /></Pressable> : null}
          </Panel>
        ) : null}
        <Columns>
          <StatCard featured title="Capital invertido" value={money(data.invested)} icon={Banknote} />
          <StatCard title="Cobros de cuotas" value={money(data.installmentPayments)} icon={CreditCard} />
        </Columns>
        <View style={s.pair}>
          <StatCard compact title="Pagos iniciales" value={money(data.downPayments)} icon={CreditCard} />
          <StatCard compact title="Clientes" value={count(data.customers)} icon={Users} />
          {wide ? <StatCard compact title="Financiamientos activos" value={count(data.activeLoans)} icon={Smartphone} /> : null}
        </View>
        {!wide ? <View style={s.pair}><StatCard compact title="Financiamientos activos" value={count(data.activeLoans)} icon={Smartphone} /><View style={{ flex: 1, paddingHorizontal: 21 }} /></View> : null}

        <Columns stretch weights={[5, 4]}>
          <Panel style={s.grow}>
            <View style={{ marginBottom: 16 }}><SectionTitle right={<Text style={s.small}>DOP</Text>}>Ganancias</SectionTitle></View>
            <EarningsCard invested={data.invested} earnings={data.earnings} />
          </Panel>
          <Panel style={s.grow}>
            <SectionTitle right={<CircleAlert size={19} color={c.danger} />}>Cuotas vencidas</SectionTitle>
            <View style={[s.overdue, wide && s.overdueWide]}>
              <View style={wide ? undefined : { flex: 0.7 }}>
                <Text style={s.overdueBig}>{count(data.overdueInstallments)}</Text><Text style={s.small}>Cuotas vencidas</Text>
                <Text style={[s.overdueMid, { marginTop: 16 }]}>{count(late?.total ?? 0)}</Text><Text style={s.small}>Clientes atrasados</Text>
              </View>
              <View style={wide ? undefined : s.overdueRight}><Text style={s.overdueMid} numberOfLines={1} adjustsFontSizeToFit>{money(data.overdueBalance)}</Text><Text style={[s.small, { marginTop: 6 }]}>Saldo vencido</Text></View>
            </View>
            <View style={{ gap: 8, marginBottom: 20 }}>
              <Line label="1 cuota vencida" value={clients(late?.one ?? 0)} />
              <Line label="2 cuotas vencidas" value={clients(late?.two ?? 0)} />
              <Line label="3 o más cuotas vencidas" value={clients(late?.threePlus ?? 0)} />
            </View>
            <View style={s.rate}>
              <Line label="Tasa de cuotas pagadas este mes" value={`${data.collectionRate}%`} />
              <View style={{ marginTop: 12 }}><Progress percent={data.collectionRate} label="Tasa de cuotas pagadas este mes" /></View>
            </View>
            <Pressable accessibilityRole="link" onPress={onCollections} style={s.more} hitSlop={8}><Text style={s.link}>Ir a cobros</Text><ArrowRight size={14} color={c.accent} /></Pressable>
          </Panel>
        </Columns>

        {data.levelStats ? <LevelsPanel stats={data.levelStats} /> : null}

        <Columns>
          <Panel style={s.grow}>
            <SectionTitle right={<Text accessibilityRole="link" onPress={onCollections} style={s.link}>Ver todas</Text>}>Próximas cuotas</SectionTitle>
            <Text style={[s.small, { marginTop: 4 }]}>Vencen en los próximos siete días</Text>
            {data.upcoming.length ? data.upcoming.map((row, index) => (
              <View key={`${row.dueDate}-${index}`} style={[s.row, index > 0 && s.divider]}>
                <CustomerLabel name={row.customer} />
                <Text style={[s.small, { marginTop: 8 }]}>{row.device}</Text>
                <View style={s.rowBottom}><Text style={s.small}>{dateOnly(row.dueDate)}</Text><Text style={s.amount}>{money(row.amount)}</Text></View>
              </View>
            )) : <EmptyState title="No hay cuotas próximas" description="Aquí verás las cuotas que vencen en los próximos siete días." />}
          </Panel>
          <Panel style={s.grow}>
            <SectionTitle right={<Activity size={18} color={c.muted} />}>Actividad reciente</SectionTitle>
            <Text style={[s.small, { marginTop: 4 }]}>Últimos cobros y solicitudes</Text>
            {data.recent.length ? data.recent.map((row, index) => {
              const paid = row.amount !== null;
              const Icon = paid ? CreditCard : Activity;
              return (
                <View key={`${row.date}-${index}`} style={[s.activity, index > 0 && s.divider]}>
                  <View style={[s.activityIcon, { backgroundColor: paid ? c.positiveSoft : c.accentSoft }]}><Icon size={17} color={paid ? c.positive : c.accent} /></View>
                  <View style={{ flex: 1 }}><Text style={s.activityTitle}>{row.title}</Text><Text style={s.small}>{row.detail}</Text><Text style={s.meta}>{shortDateTime(row.date)}</Text></View>
                  {paid ? <Text style={[s.activityTitle, { color: c.positive }]}>{money(row.amount)}</Text> : null}
                </View>
              );
            }) : <EmptyState title="No hay actividad para mostrar" description="Los cobros y las solicitudes aparecerán aquí cuando se registren." />}
          </Panel>
        </Columns>

        <Panel>
          <View style={{ marginBottom: 16 }}><SectionTitle>Accesos rápidos</SectionTitle></View>
          <View style={wide ? s.pair : { gap: 12 }}>
            <Shortcut icon={ClipboardList} title="Solicitudes" text={`${count(data.applications)} registradas en tu alcance`} onPress={onRequests} />
            <Shortcut icon={Users} title="Clientes" text="Consultar expedientes e historial" onPress={onCustomers} />
          </View>
        </Panel>
      </> : null}
    </ScrollView>
  );
}

function Shortcut({ icon: Icon, title, text, onPress }: { icon: LucideIcon; title: string; text: string; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.shortcut, pressed && { backgroundColor: c.accentSoft, borderColor: c.accentLine }]}>
      <View style={s.shortcutIcon}><Icon size={20} color={c.accent} /></View>
      <View style={{ flex: 1 }}><Text style={s.shortcutTitle}>{title}</Text><Text style={s.small}>{text}</Text></View>
      <ArrowRight size={17} color={c.muted} />
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.canvas },
  content: { padding: 16, paddingTop: 24, gap: 16 },
  pair: { flexDirection: "row", gap: 16, alignItems: "stretch" },
  grow: { flexGrow: 1 },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  link: { fontSize: 13, fontWeight: "600", color: c.accent },
  overdue: { flexDirection: "row", gap: 16, marginVertical: 24 },
  overdueWide: { flexDirection: "column" },
  overdueRight: { flex: 1, borderLeftWidth: 1, borderLeftColor: c.line, paddingLeft: 16 },
  overdueBig: { fontSize: 36, lineHeight: 42, fontWeight: "700", letterSpacing: -1, color: c.danger },
  overdueMid: { fontSize: 23, lineHeight: 30, fontWeight: "700", letterSpacing: -0.8, color: c.danger },
  rate: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 20 },
  more: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 22, alignSelf: "flex-start" },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  row: { paddingVertical: 16 },
  rowBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 },
  amount: { fontSize: 14, fontWeight: "700", letterSpacing: -0.4, color: c.ink },
  activity: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 16 },
  activityIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  activityTitle: { fontSize: 13, lineHeight: 19, fontWeight: "600", color: c.ink },
  meta: { marginTop: 4, fontSize: 11, color: c.muted },
  pendingCount: { minWidth: 40, minHeight: 40, borderRadius: 12, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#1447E6" },
  pendingText: { fontSize: 18, fontWeight: "700", color: "#FFFFFF" },
  allPending: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderTopWidth: 1, borderTopColor: c.line },
  shortcut: { flex: 1, minHeight: 80, flexDirection: "row", alignItems: "center", gap: 14, borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 16 },
  shortcutIcon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft },
  shortcutTitle: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: c.ink },
}));
