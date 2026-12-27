import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ApiError, fetchBoard, type ApplicationBoard, type ApplicationSummary } from "../api";
import { count, frequencyLabel, money, statusLabels } from "../format";
import { markSeen } from "../background";
import { CheckCheck, Clock3, Plus, SearchCheck } from "../icons";
import { useBottomSpace } from "../layout";
import { openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Button, CustomerLabel, EmptyState, Notice, PageTitle, Pager, Panel, PanelHeading, Select, StatusBadge, Tag } from "../ui";

let cache: ApplicationBoard | null = null; // se muestra al instante al volver; luego se refresca
let generation = 0; // sube al cerrar sesión: una respuesta tardía no debe dejar datos de otro usuario
export function clearListCache() { cache = null; generation += 1; }

/** Mismo contenido que /solicitudes en la web: pendientes, evaluadas y filtro por vendedor. */
export function ListScreen({ pushState, onOpen, onPending, selectedId, hidden }: { pushState: string; onPending: (count: number) => void; onOpen: (id: string) => void; selectedId?: string | null; hidden?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const bottom = useBottomSpace();
  const [board, setBoard] = useState<ApplicationBoard | null>(cache);
  const [filter, setFilter] = useState({ page: 1, seller: "" });
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async (manual = false) => {
    const mine = ++request.current;
    const started = generation;
    if (manual) setRefreshing(true);
    try {
      const fresh = await fetchBoard(filter.page, filter.seller);
      if (mine !== request.current || started !== generation) return; // cambió el filtro o la sesión mientras cargaba
      setBoard(fresh); setError(null);
      if (!filter.seller) {
        onPending(fresh.pendingCount);
        if (filter.page === 1) cache = fresh;
        // Solo se marcan como vistas si el usuario realmente tiene la lista completa a la vista.
        if (AppState.currentState === "active") markSeen(fresh.items).catch(() => undefined);
      }
    }
    catch (e) { if (mine === request.current) setError(e instanceof ApiError ? e.message : "No se pudieron cargar las solicitudes."); }
    finally { if (mine === request.current) setRefreshing(false); }
  }, [filter, onPending]);

  // Al volver de una solicitud (o al decidirla) se consulta otra vez. Debajo de una ficha no consulta ni marca como vistas.
  useEffect(() => {
    if (hidden) return;
    load();
    const timer = setInterval(() => load(), 45000);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") load(); });
    return () => { request.current += 1; clearInterval(timer); sub.remove(); };
  }, [load, hidden, selectedId]);

  const rows = (items: ApplicationSummary[]) => items.map((item, index) => <ApplicationRow key={item.id} item={item} first={index === 0} selected={item.id === selectedId} showSeller={Boolean(board?.isAdmin)} onOpen={onOpen} />);
  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingBottom: bottom }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[c.action]} progressBackgroundColor={c.surface} />}>
      <PageTitle title="Solicitudes de financiamiento" description={board && !board.isAdmin ? "Consulta y evalúa las solicitudes pendientes." : "Consulta todas las solicitudes e identifica al vendedor que registró cada una."} />
      <View style={{ alignSelf: "flex-start", marginBottom: 8 }}><Button icon={Plus} label="Nueva solicitud" onPress={() => openWeb("/solicitudes/nueva")} /></View>
      {pushState === "denied" ? <Notice text="Las notificaciones están desactivadas. Actívalas en los ajustes del teléfono para enterarte de las solicitudes nuevas." /> : null}
      {error ? <Notice tone="warning" text={error} /> : null}
      {!board && !error ? <ActivityIndicator style={{ marginTop: 32 }} color={c.accent} size="large" /> : null}
      {board?.isAdmin ? (
        <Panel style={{ padding: 16 }}>
          <Select label="Vendedor" value={filter.seller} onChange={(seller) => setFilter({ page: 1, seller })} options={[{ value: "", label: "Todos los vendedores" }, ...board.sellers.map((seller) => ({ value: seller.id, label: seller.name }))]} />
        </Panel>
      ) : null}
      {board ? <>
        <Panel flush style={{ borderColor: c.accentLine }}>
          <PanelHeading title="Solicitudes pendientes" description="Por evaluar o esperando documentación." icon={Clock3}><View style={s.pendingCount}><Text style={s.pendingText}>{count(board.pendingCount)}</Text></View></PanelHeading>
          {board.items.length ? rows(board.items) : <EmptyState title="Todo al día" description="No hay solicitudes pendientes de evaluación ni de documentación." />}
        </Panel>
        <Panel flush>
          <PanelHeading title="Solicitudes evaluadas" description="Aprobadas y rechazadas." icon={CheckCheck}><View style={s.historyCount}><Text style={s.historyText}>{count(board.historyCount)}</Text></View></PanelHeading>
          {board.history.length ? rows(board.history) : <EmptyState title="Todavía no hay decisiones" description="Las solicitudes aprobadas o rechazadas aparecerán aquí." />}
          {board.historyCount > 0 ? (
            <Pager page={board.historyPage} pages={board.historyPages} onPage={(page) => setFilter({ ...filter, page })} />
          ) : null}
        </Panel>
      </> : null}
    </ScrollView>
  );
}

export function ApplicationRow({ item, first, selected, showSeller, onOpen }: { item: ApplicationSummary; first: boolean; selected: boolean; showSeller: boolean; onOpen: (id: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, !first && s.divider, (pressed || selected) && { backgroundColor: selected ? c.accentSoft : c.subtle }]}>
      <CustomerLabel name={item.customerName} />
      {item.newCustomer ? <Tag tone="accent" label="Cliente nuevo" /> : null}
      {showSeller ? <Text style={s.small}>Vendedor: <Text style={{ color: c.secondary, fontWeight: "500" }}>{item.sellerName ?? "Usuario registrado"}</Text></Text> : null}
      <View style={s.rowMiddle}><Text style={[s.small, { flexShrink: 1 }]}>{item.device}</Text><StatusBadge status={item.status} label={statusLabels[item.status] ?? item.status} /></View>
      {item.adjustmentRequiresApproval ? <Text style={[s.small, { color: c.warning }]}>Ajuste sujeto a aprobación</Text> : null}
      <View style={s.rowBottom}>
        <View style={{ flexGrow: 1 }}><Text style={s.small}>{item.variableInstallments ? "Cuota inicial" : "Cuota"} {frequencyLabel(item.frequency)}</Text><Text style={s.amount}>{money(item.installment)}</Text></View>
        <Button small kind="outline" icon={SearchCheck} label="Revisar solicitud" onPress={() => onOpen(item.id)} />
      </View>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.canvas },
  content: { padding: 16, paddingTop: 24, gap: 20 },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  pendingCount: { minWidth: 40, minHeight: 40, borderRadius: 12, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#1447E6" },
  pendingText: { fontSize: 18, fontWeight: "700", color: "#FFFFFF" },
  historyCount: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: c.soft },
  historyText: { fontSize: 14, fontWeight: "600", color: c.secondary },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  row: { padding: 20, gap: 14 },
  rowMiddle: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowBottom: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 },
  amount: { marginTop: 4, fontSize: 18, lineHeight: 26, fontWeight: "700", color: c.ink, fontVariant: ["tabular-nums"] },
}));
