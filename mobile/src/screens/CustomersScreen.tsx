import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ApiError, customerPhotoSource, fetchCustomers, type CustomerPage, type CustomerSummary } from "../api";
import { count, money } from "../format";
import { ArrowUpRight, Search, UserPlus } from "../icons";
import { useBottomSpace } from "../layout";
import { openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Button, CustomerLabel, EmptyState, IconButton, Input, Notice, PageTitle, Pager, Panel, PanelHeading, Select, Tag } from "../ui";

let cache: CustomerPage | null = null;
let generation = 0; // sube al cerrar sesión: una respuesta tardía no debe dejar datos de otro usuario
export function clearCustomersCache() { cache = null; generation += 1; }

export const riskTone: Record<string, "positive" | "accent" | "warning" | "danger"> = { low: "positive", moderate_low: "accent", review_required: "warning", high: "danger" };

/** Mismo contenido que /clientes en la web, para consulta. Crear y editar expedientes se hace en la web. */
export function CustomersScreen({ onOpen, selectedId }: { onOpen: (id: string) => void; selectedId?: string | null }) {
  const s = useStyles();
  const { c } = useTheme();
  const bottom = useBottomSpace();
  const [data, setData] = useState<CustomerPage | null>(cache);
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<{ search: string; portfolio?: string; page: number }>({ search: "", page: 1 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    const started = generation;
    setBusy(true);
    try {
      const fresh = await fetchCustomers(filter.search, filter.portfolio, filter.page);
      if (mine !== request.current || started !== generation) return;
      setData(fresh); setError(null);
      if (!filter.search && filter.portfolio === undefined && filter.page === 1) cache = fresh;
    }
    catch (e) { if (mine === request.current) setError(e instanceof ApiError ? e.message : "No se pudieron cargar los clientes."); }
    finally { if (mine === request.current) setBusy(false); }
  }, [filter]);
  useEffect(() => { load(); return () => { request.current += 1; }; }, [load]);

  // Busca sola al dejar de escribir.
  useEffect(() => {
    const timer = setTimeout(() => setFilter((current) => current.search === text.trim() ? current : { ...current, search: text.trim(), page: 1 }), 450);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingBottom: bottom }]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={busy && data !== null} onRefresh={load} colors={[c.action]} progressBackgroundColor={c.surface} />}>
      <PageTitle title="Clientes" description="Expedientes, datos laborales y evaluación crediticia interna de tus clientes." />
      <View style={{ alignSelf: "flex-start" }}><Button icon={UserPlus} label="Nuevo cliente en la web" onPress={() => openWeb("/clientes")} /></View>
      <Panel style={{ padding: 16, gap: 14 }}>
        <Input label="Buscar" value={text} onChangeText={setText} placeholder="Nombre, documento, teléfono o empresa" autoCorrect={false} maxLength={80} returnKeyType="search" right={<IconButton icon={Search} label="Buscar" onPress={() => setFilter({ ...filter, search: text.trim(), page: 1 })} />} />
        {data ? <Select label="Responsable de cobro" value={filter.portfolio ?? data.portfolio} onChange={(portfolio) => setFilter({ ...filter, portfolio, page: 1 })} options={portfolioOptions(data)} /> : null}
      </Panel>
      {error ? <Notice text={error} /> : null}
      {!data && !error ? <ActivityIndicator style={{ marginTop: 32 }} color={c.accent} size="large" /> : null}
      {data ? (
        <Panel flush>
          <PanelHeading title="Expedientes" description={`${count(data.count)} ${data.count === 1 ? "resultado" : "resultados"}`} />
          {data.items.length ? data.items.map((item, index) => <CustomerRow key={item.id} item={item} first={index === 0} selected={item.id === selectedId} onOpen={onOpen} />)
            : <EmptyState title={filter.search ? "No encontramos ese cliente" : "Todavía no hay clientes"} description={filter.search ? "Prueba con otro nombre, documento o número de teléfono." : "Los expedientes aparecerán aquí cuando se registren."} />}
          {data.count > 0 ? <Pager page={data.page} pages={data.pages} onPage={(page) => setFilter({ ...filter, page })} /> : null}
        </Panel>
      ) : null}
    </ScrollView>
  );
}

export function portfolioOptions({ userId, sellers }: { userId: string; sellers: { id: string; name: string }[] }) {
  return [{ value: "", label: "Todas las carteras visibles" }, { value: userId, label: "Mi cartera" }, ...sellers.map((item) => ({ value: item.id, label: item.name })), { value: "unassigned", label: "Sin responsable (registros anteriores)" }];
}

function CustomerRow({ item, first, selected, onOpen }: { item: CustomerSummary; first: boolean; selected: boolean; onOpen: (id: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const cell = (label: string, value: string, strong?: boolean) => <View style={s.cell}><Text style={s.small}>{label}</Text><Text style={[s.value, strong && { fontWeight: "700", color: c.positive }]}>{value}</Text></View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ficha de ${item.name}`} onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, !first && s.divider, (pressed || selected) && { backgroundColor: selected ? c.accentSoft : c.subtle }]}>
      <CustomerLabel name={item.name} photo={item.photoVersion ? customerPhotoSource(item.id, item.photoVersion) : undefined} />
      <Tag tone={item.score !== null ? riskTone[item.riskLevel] ?? "neutral" : "neutral"} label={item.score !== null ? `${item.score}/100 · ${item.riskLabel}` : "Sin calificar"} />
      <Text style={s.small}>Responsable de cobro: {item.responsible}</Text>
      <View style={s.grid}>
        {cell("Documento", item.identityNumber || "—")}{cell("Teléfono", item.phone || "—")}
        {cell("Empleo / empresa", item.employer || "—")}{cell("Precio máx. sugerido", item.maxPrice ? money(item.maxPrice) : "—", Boolean(item.maxPrice))}
      </View>
      <View style={s.open}><Text style={s.link}>Abrir ficha y perfil crediticio</Text><ArrowUpRight size={15} color={c.accent} /></View>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.canvas },
  content: { padding: 16, paddingTop: 24, gap: 20 },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  link: { fontSize: 14, fontWeight: "600", color: c.accent },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  row: { padding: 20, gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  cell: { width: "50%", paddingRight: 10 },
  value: { marginTop: 2, fontSize: 14, lineHeight: 20, fontWeight: "500", color: c.secondary, fontVariant: ["tabular-nums"] },
  open: { flexDirection: "row", alignItems: "center", gap: 4 },
}));
