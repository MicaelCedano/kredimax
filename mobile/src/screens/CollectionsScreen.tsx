import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ApiError, customerPhotoSource, fetchCollectionAccounts, fetchCollections, type CollectionAccount, type CollectionAccounts, type Collections } from "../api";
import { count, dateOnly, dateTime, money, slashDate } from "../format";
import { ArrowRight, ArrowUpRight, CalendarClock, CircleAlert, ReceiptText, Search, type LucideIcon } from "../icons";
import { useNav } from "../nav";
import { Columns, RowGrid, useBottomSpace, useLayout } from "../layout";
import { openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Button, CustomerLabel, EmptyState, IconButton, Input, Notice, PageTitle, Pager, Panel, PanelHeading, Select, StatusBadge } from "../ui";
import { portfolioOptions } from "./CustomersScreen";

let cache: Collections | null = null;
let accountsCache: CollectionAccounts | null = null;
let generation = 0; // sube al cerrar sesión: una respuesta tardía no debe dejar datos de otro usuario
export function clearCollectionsCache() { cache = null; accountsCache = null; generation += 1; }

const installmentLabels: Record<string, string> = { pending: "Pendiente", partial: "Pago parcial", overdue: "Vencida", paid: "Pagada" };
const accountTone: Record<string, string> = { current: "paid", due: "partial", overdue: "overdue", settled: "paid_off", none: "draft" };
type Section = "installments" | "customers" | "payments";
const sections: { key: Section; label: string }[] = [{ key: "installments", label: "Por cobrar" }, { key: "customers", label: "Clientes" }, { key: "payments", label: "Pagos" }];

/** Mismo contenido que /cobros en la web, para consulta. Los pagos se registran en la web. */
export function CollectionsScreen({ onCustomer }: { onCustomer: (id: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const { open } = useNav();
  const bottom = useBottomSpace();
  const { split } = useLayout();
  const [section, setSection] = useState<Section>("installments");
  const [data, setData] = useState<Collections | null>(cache);
  const [pages, setPages] = useState({ installments: 1, payments: 1 });
  const [accounts, setAccounts] = useState<CollectionAccounts | null>(accountsCache);
  const [text, setText] = useState("");
  const [filter, setFilter] = useState({ search: "", status: "", portfolio: "", page: 1 });
  const [error, setError] = useState<string | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  const accountsRequest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    const started = generation;
    try {
      const fresh = await fetchCollections(pages.installments, pages.payments);
      if (mine !== request.current || started !== generation) return;
      setData(fresh); setError(null);
      if (pages.installments === 1 && pages.payments === 1) cache = fresh;
    } catch (e) { if (mine === request.current) setError(e instanceof ApiError ? e.message : "No se pudieron cargar los cobros."); }
  }, [pages]);
  const loadAccounts = useCallback(async () => {
    const mine = ++accountsRequest.current;
    const started = generation;
    try {
      const fresh = await fetchCollectionAccounts(filter);
      if (mine !== accountsRequest.current || started !== generation) return;
      setAccounts(fresh); setAccountsError(null);
      if (!filter.search && !filter.status && !filter.portfolio && filter.page === 1) accountsCache = fresh;
    } catch (e) { if (mine === accountsRequest.current) setAccountsError(e instanceof ApiError ? e.message : "No se pudo consultar el estado de los clientes."); }
  }, [filter]);
  useEffect(() => { load(); return () => { request.current += 1; }; }, [load]);
  useEffect(() => { if (section === "customers") loadAccounts(); return () => { accountsRequest.current += 1; }; }, [section, loadAccounts]);
  useEffect(() => {
    const timer = setTimeout(() => setFilter((current) => current.search === text.trim() ? current : { ...current, search: text.trim(), page: 1 }), 450);
    return () => clearTimeout(timer);
  }, [text]);
  async function refresh() { setRefreshing(true); await Promise.all([load(), section === "customers" ? loadAccounts() : null]); setRefreshing(false); }

  const stat = (Icon: LucideIcon, label: string, value: string, tone: "accent" | "warning" | "danger", red?: boolean) => (
    <Panel key={label} style={[s.stat, split && { flexBasis: "22%" }]}><View style={[s.statIcon, { backgroundColor: c[`${tone}Soft`] }]}><Icon size={18} color={c[tone]} /></View><Text style={s.small}>{label}</Text><Text style={[s.statValue, value.length > 11 && { fontSize: value.length > 15 ? 14 : 17 }, red && { color: c.danger }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text></Panel>
  );
  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingBottom: bottom }]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[c.action]} progressBackgroundColor={c.surface} />}>
      <PageTitle title="Cobros" description="Consulta las cuotas, el estado de tus clientes y el historial de pagos."
        action={data?.canRecord ? <Button iconRight={ArrowUpRight} label="Registrar pago en la web" onPress={() => openWeb("/cobros")} /> : undefined} />
      {error ? <Notice text={error} /> : null}
      {!data && !error ? <ActivityIndicator style={{ marginTop: 32 }} color={c.accent} size="large" /> : null}
      {data ? <>
        <View style={s.stats}>
          {stat(ReceiptText, "Cuotas pendientes", count(data.stats.open), "accent")}
          {stat(CalendarClock, "Cuotas vencidas", count(data.stats.overdue), "warning")}
          {stat(CircleAlert, "Saldo vencido", money(data.stats.overdueBalance), "danger", true)}
          {stat(CircleAlert, "Mora pendiente", money(data.stats.lateFees), "danger", true)}
        </View>
        <View style={s.tabs}>{sections.map(({ key, label }) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: section === key }} onPress={() => setSection(key)} style={[s.tab, section === key && { backgroundColor: c.surface }]}><Text style={[s.tabText, section === key && { color: c.accent }]}>{label}</Text></Pressable>)}</View>

        {section === "installments" ? (
          <Panel flush>
            <PanelHeading title={`Cuotas por cobrar · ${count(data.installments.count)}`} description="La cuota que toca pagar de cada financiamiento y las vencidas." />
            {data.installments.items.length ? <RowGrid line={c.line}>{data.installments.items.map((row) => (
              <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Abrir ficha de ${row.customerName}`} onPress={() => onCustomer(row.customerId)} style={({ pressed }) => [s.row, pressed && { backgroundColor: c.subtle }]}>
                <CustomerLabel name={row.customerName} />
                <View style={s.between}><Text style={s.small}>Vencimiento: {dateOnly(row.dueDate)}</Text><StatusBadge status={row.status} label={installmentLabels[row.status] ?? row.status} /></View>
                <View style={s.amounts}>
                  <Amount label="Cuota" value={money(row.due)} /><Amount label="Abonado" value={money(row.paid)} /><Amount label="Saldo" value={money(row.balance)} strong />
                </View>
                {row.lateFee ? <Text style={s.late}>+ mora {money(row.lateFee)}</Text> : null}
              </Pressable>
            ))}</RowGrid> : <EmptyState title="Estás al día" description="No hay cuotas pendientes por cobrar." />}
            {data.installments.count > 0 ? <Pager page={data.installments.page} pages={data.installments.pages} onPage={(page) => setPages({ ...pages, installments: page })} /> : null}
          </Panel>
        ) : null}

        {section === "customers" ? <>
          <Panel style={{ padding: 16, gap: 14 }}>
            <Input label="Buscar cliente" value={text} onChangeText={setText} placeholder="Nombre, cédula o teléfono" autoCorrect={false} maxLength={100} returnKeyType="search" right={<IconButton icon={Search} label="Buscar" onPress={() => setFilter({ ...filter, search: text.trim(), page: 1 })} />} />
            {accounts ? <Columns gap={14}>
              <Select label="Estado de cobro" value={filter.status} onChange={(status) => setFilter({ ...filter, status, page: 1 })} options={accounts.statuses.map((item) => ({ value: item.value, label: `${item.label} (${count(item.count)})` }))} />
              <Select label="Responsable de cobro" value={filter.portfolio} onChange={(portfolio) => setFilter({ ...filter, portfolio, page: 1 })} options={portfolioOptions(accounts)} />
            </Columns> : null}
          </Panel>
          {accountsError ? <Notice text={accountsError} /> : null}
          {!accounts && !accountsError ? <ActivityIndicator style={{ marginTop: 16 }} color={c.accent} size="large" /> : null}
          {accounts ? (
            <Panel flush>
              <PanelHeading title="Estado de cobro por cliente" description={`${count(accounts.count)} ${accounts.count === 1 ? "cliente encontrado" : "clientes encontrados"}`} />
              {accounts.items.length ? <RowGrid line={c.line}>{accounts.items.map((row) => <AccountRow key={row.id} row={row} onOpen={onCustomer} />)}</RowGrid> : <EmptyState title="No hay clientes con estos filtros" description="Prueba otro estado, nombre o responsable." />}
              {accounts.count > 0 ? <Pager page={accounts.page} pages={accounts.pages} onPage={(page) => setFilter({ ...filter, page })} /> : null}
            </Panel>
          ) : null}
        </> : null}

        {section === "payments" ? (
          <Panel flush>
            <PanelHeading title={`Historial de pagos · ${count(data.payments.count)}`} description="Comprobantes y movimientos registrados." />
            {data.payments.items.length ? <RowGrid line={c.line}>{data.payments.items.map((row) => (
              <View key={row.id} style={s.row}>
                <CustomerLabel name={row.customerName} />
                <View style={s.between}><Text style={s.small}>{dateTime(row.receivedAt)}</Text><StatusBadge status={row.reversed ? "reversed" : "registered"} label={row.reversed ? "Revertido" : "Registrado"} /></View>
                <View style={s.between}><Text style={s.payment}>{money(row.amount)}</Text><Text style={[s.small, { flexShrink: 1, textAlign: "right" }]}>{row.method}{row.reference ? `\n${row.reference}` : ""}</Text></View>
                <Pressable accessibilityRole="button" onPress={() => open({ kind: "receipt", id: row.id })} hitSlop={10} style={s.receipt}><Text style={s.link}>Ver recibo</Text><ArrowRight size={14} color={c.accent} /></Pressable>
              </View>
            ))}</RowGrid> : <EmptyState title="Todavía no hay pagos" description="Aquí aparecerá el historial cuando se registre el primer pago." />}
            {data.payments.count > 0 ? <Pager page={data.payments.page} pages={data.payments.pages} onPage={(page) => setPages({ ...pages, payments: page })} /> : null}
          </Panel>
        ) : null}
      </> : null}
    </ScrollView>
  );
}

function Amount({ label, value, strong, danger }: { label: string; value: string; strong?: boolean; danger?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  return <View style={{ flex: 1 }}><Text style={s.tiny}>{label}</Text><Text style={[s.amount, strong && { fontWeight: "700", color: c.ink }, danger && { color: c.danger }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text></View>;
}

function AccountRow({ row, onOpen }: { row: CollectionAccount; onOpen: (id: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ficha de ${row.name}`} onPress={() => onOpen(row.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: c.subtle }]}>
      <CustomerLabel name={row.name} photo={row.photoVersion ? customerPhotoSource(row.id, row.photoVersion) : undefined} />
      <View style={s.between}><StatusBadge status={accountTone[row.status] ?? "draft"} label={row.statusLabel} />{row.overdueDays > 0 ? <Text style={[s.small, { color: c.danger }]}>{row.overdueDays} días de atraso</Text> : null}</View>
      <Text style={s.small}>{row.identity ?? "Sin cédula"} · {row.phone ?? "Sin teléfono"}{"\n"}Responsable de cobro: {row.responsible}</Text>
      <View style={[s.amounts, { flexWrap: "wrap", rowGap: 12 }]}>
        <View style={s.half}><Amount strong label="Saldo pendiente" value={money(row.balance)} /></View><View style={s.half}><Amount strong danger label="Saldo vencido" value={money(row.overdueBalance)} /></View>
        <View style={s.half}><Amount label="Cuotas pendientes" value={`${row.pendingInstallments} · ${row.overdueInstallments} vencidas`} /></View><View style={s.half}><Amount label="Vencimiento pendiente" value={slashDate(row.nextDueDate)} /></View>
      </View>
      {row.promise ? <Text style={[s.small, { color: row.promise.status === "broken" ? c.danger : c.secondary }]}>Promesa {row.promise.label.toLowerCase()}: {money(row.promise.amount)} · {slashDate(row.promise.date)}</Text> : null}
      {row.followUpDate ? <Text style={[s.small, { color: c.secondary }]}>Seguimiento: {slashDate(row.followUpDate)}</Text> : null}
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.canvas },
  content: { padding: 16, paddingTop: 24, gap: 20 },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  tiny: { fontSize: 11, lineHeight: 16, color: c.muted },
  link: { fontSize: 13, fontWeight: "600", color: c.accent },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  stat: { flexGrow: 1, flexBasis: "46%", padding: 16 },
  statIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  statValue: { marginTop: 4, fontSize: 21, lineHeight: 28, fontWeight: "700", letterSpacing: -0.6, color: c.ink, fontVariant: ["tabular-nums"] },
  tabs: { flexDirection: "row", gap: 6, borderRadius: 16, backgroundColor: c.soft, padding: 5 },
  tab: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  tabText: { fontSize: 14, fontWeight: "600", color: c.muted },
  row: { padding: 20, gap: 12 },
  between: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  amounts: { flexDirection: "row", gap: 8, borderRadius: 10, backgroundColor: c.subtle, padding: 12 },
  half: { flexBasis: "46%", flexGrow: 1, flexDirection: "row" },
  amount: { marginTop: 3, fontSize: 13, lineHeight: 18, color: c.secondary, fontVariant: ["tabular-nums"] },
  late: { fontSize: 13, fontWeight: "600", color: c.danger },
  payment: { fontSize: 18, lineHeight: 26, fontWeight: "700", color: c.ink, fontVariant: ["tabular-nums"] },
  receipt: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
}));
