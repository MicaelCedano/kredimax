import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ApiError, fetchBoard, type ApplicationBoard, type ApplicationSummary } from "../api";
import { count, frequencyLabel, money, statusLabels } from "../format";
import { markSeen } from "../background";
import { CheckCheck, ChevronDown, Clock3, Plus, SearchCheck } from "../icons";
import { NAV_SPACE, openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Button, CustomerLabel, EmptyState, Notice, PageTitle, Panel, PanelHeading, StatusBadge } from "../ui";

let cache: ApplicationBoard | null = null; // se muestra al instante al volver; luego se refresca
let generation = 0; // sube al cerrar sesión: una respuesta tardía no debe dejar datos de otro usuario
export function clearListCache() { cache = null; generation += 1; }

/** Mismo contenido que /solicitudes en la web: pendientes, evaluadas y filtro por vendedor. */
export function ListScreen({ pushState, onOpen, selectedId }: { pushState: string; onOpen: (id: string) => void; selectedId?: string | null }) {
  const s = useStyles();
  const { c } = useTheme();
  const [board, setBoard] = useState<ApplicationBoard | null>(cache);
  const [filter, setFilter] = useState({ page: 1, seller: "" });
  const [picking, setPicking] = useState(false);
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
        if (filter.page === 1) cache = fresh;
        // Solo se marcan como vistas si el usuario realmente tiene la lista completa a la vista.
        if (AppState.currentState === "active") markSeen(fresh.items).catch(() => undefined);
      }
    }
    catch (e) { if (mine === request.current) setError(e instanceof ApiError ? e.message : "No se pudieron cargar las solicitudes."); }
    finally { if (mine === request.current) setRefreshing(false); }
  }, [filter]);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(), 45000);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") load(); });
    return () => { request.current += 1; clearInterval(timer); sub.remove(); };
  }, [load]);

  const sellerName = board?.sellers.find((seller) => seller.id === filter.seller)?.name ?? "Todos los vendedores";
  const rows = (items: ApplicationSummary[]) => items.map((item, index) => <ApplicationRow key={item.id} item={item} first={index === 0} selected={item.id === selectedId} showSeller={Boolean(board?.isAdmin)} onOpen={onOpen} />);
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[c.action]} progressBackgroundColor={c.surface} />}>
      <PageTitle title="Solicitudes de financiamiento" description={board && !board.isAdmin ? "Consulta y evalúa las solicitudes pendientes." : "Consulta todas las solicitudes e identifica al vendedor que registró cada una."} />
      <View style={{ alignSelf: "flex-start", marginBottom: 8 }}><Button icon={Plus} label="Nueva solicitud" onPress={() => openWeb("/solicitudes/nueva")} /></View>
      {pushState === "denied" ? <Notice text="Las notificaciones están desactivadas. Actívalas en los ajustes del teléfono para enterarte de las solicitudes nuevas." /> : null}
      {error ? <Notice tone="warning" text={error} /> : null}
      {!board && !error ? <ActivityIndicator style={{ marginTop: 32 }} color={c.accent} size="large" /> : null}
      {board?.isAdmin ? (
        <Panel style={{ padding: 16 }}>
          <Text style={s.label}>Vendedor</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Vendedor: ${sellerName}`} onPress={() => setPicking(true)} style={s.select}><Text style={s.selectText} numberOfLines={1}>{sellerName}</Text><ChevronDown size={17} color={c.muted} /></Pressable>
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
            <View style={s.pager}>
              <PagerLink label="Anterior" disabled={board.historyPage <= 1} onPress={() => setFilter({ ...filter, page: board.historyPage - 1 })} />
              <Text style={s.small}>Página {board.historyPage} de {board.historyPages}</Text>
              <PagerLink label="Siguiente" disabled={board.historyPage >= board.historyPages} onPress={() => setFilter({ ...filter, page: board.historyPage + 1 })} />
            </View>
          ) : null}
        </Panel>
      </> : null}
      {picking && board ? (
        <Modal transparent animationType="fade" onRequestClose={() => setPicking(false)} statusBarTranslucent navigationBarTranslucent>
          <Pressable style={s.backdrop} onPress={() => setPicking(false)}>
            <ScrollView style={s.options} contentContainerStyle={{ padding: 8 }}>
              {[{ id: "", name: "Todos los vendedores" }, ...board.sellers].map((seller) => {
                const active = seller.id === filter.seller;
                return <Pressable key={seller.id} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { setPicking(false); setFilter({ page: 1, seller: seller.id }); }} style={[s.option, active && { backgroundColor: c.accentSoft }]}><Text style={[s.optionText, active && { color: c.accent, fontWeight: "600" }]}>{seller.name}</Text></Pressable>;
              })}
            </ScrollView>
          </Pressable>
        </Modal>
      ) : null}
    </ScrollView>
  );
}

function PagerLink({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={{ minHeight: 44, justifyContent: "center" }}><Text style={[s.pagerText, { color: disabled ? c.muted : c.accent }]}>{label}</Text></Pressable>;
}

function ApplicationRow({ item, first, selected, showSeller, onOpen }: { item: ApplicationSummary; first: boolean; selected: boolean; showSeller: boolean; onOpen: (id: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, !first && s.divider, (pressed || selected) && { backgroundColor: selected ? c.accentSoft : c.subtle }]}>
      <CustomerLabel name={item.customerName} />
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
  content: { padding: 16, paddingTop: 24, paddingBottom: NAV_SPACE + 24, gap: 20 },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  label: { fontSize: 13, fontWeight: "600", color: c.secondary, marginBottom: 8 },
  select: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: c.field, borderRadius: 12, backgroundColor: c.surface, paddingHorizontal: 12 },
  selectText: { flex: 1, fontSize: 16, color: c.ink },
  backdrop: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(5,15,32,0.42)" },
  options: { flexGrow: 0, maxHeight: "70%", width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 24, backgroundColor: c.surface },
  option: { minHeight: 48, justifyContent: "center", borderRadius: 16, paddingHorizontal: 16 },
  optionText: { fontSize: 15, color: c.ink },
  pendingCount: { minWidth: 40, minHeight: 40, borderRadius: 12, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#1447E6" },
  pendingText: { fontSize: 18, fontWeight: "700", color: "#FFFFFF" },
  historyCount: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: c.soft },
  historyText: { fontSize: 14, fontWeight: "600", color: c.secondary },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  row: { padding: 20, gap: 14 },
  rowMiddle: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowBottom: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 },
  amount: { marginTop: 4, fontSize: 18, lineHeight: 26, fontWeight: "700", color: c.ink, fontVariant: ["tabular-nums"] },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 20, paddingVertical: 6 },
  pagerText: { fontSize: 13, fontWeight: "600" },
}));
