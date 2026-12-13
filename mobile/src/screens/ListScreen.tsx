import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { ApiError, fetchApplications, type ApplicationSummary } from "../api";
import { dateTime, frequencyLabel, money } from "../format";
import { markSeen } from "../background";
import { checkForUpdate, downloadAndInstall, type AvailableUpdate } from "../update";
import { colors } from "../theme";
import { Notice, Pill } from "../ui";

let cache: ApplicationSummary[] | null = null; // se muestra al instante al volver; luego se refresca
export function clearListCache() { cache = null; }

export function ListScreen({ name, pushState, onOpen, onLogout }: { name: string; pushState: string; onOpen: (id: string) => void; onLogout: () => void }) {
  const [items, setItems] = useState<ApplicationSummary[] | null>(cache);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const loading = useRef(false);
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  useEffect(() => { checkForUpdate().then(setUpdate); }, []);

  async function installUpdate() {
    if (!update) return;
    setUpdating(true); setUpdateError(null);
    try { await downloadAndInstall(update); }
    catch { setUpdateError("No se pudo descargar la actualización. Revisa tu internet e inténtalo otra vez."); }
    finally { setUpdating(false); }
  }

  const load = useCallback(async (manual = false) => {
    if (loading.current) return;
    loading.current = true;
    if (manual) setRefreshing(true);
    try { cache = await fetchApplications(); setItems(cache);
      // Solo se marcan como vistas si el usuario realmente tiene la lista a la vista (no si la app pasó a segundo plano mientras cargaba).
      if (AppState.currentState === "active") markSeen(cache).catch(() => undefined); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : "No se pudieron cargar las solicitudes."); }
    finally { loading.current = false; setRefreshing(false); }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(), 45000);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") load(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [load]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={s.header}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Solicitudes pendientes</Text>
          <Text style={s.sub}>{name}</Text>
        </View>
        <Pressable onPress={onLogout} hitSlop={12}><Text style={s.logout}>Salir</Text></Pressable>
      </View>
      {update ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <Pressable onPress={installUpdate} disabled={updating} style={s.update}>
            <Text style={s.updateTitle}>{updating ? "Descargando actualización…" : "Hay una versión nueva de la app"}</Text>
            <Text style={s.updateText}>{updating ? "Cuando termine, Android te pedirá confirmar la instalación." : "Toca aquí para descargarla e instalarla."}</Text>
          </Pressable>
          {updateError ? <Notice tone="bad" text={updateError} /> : null}
        </View>
      ) : null}
      {pushState === "denied" ? <View style={{ paddingHorizontal: 16, paddingTop: 12 }}><Notice text="Las notificaciones están desactivadas. Actívalas en los ajustes del teléfono para enterarte de las solicitudes nuevas." /></View> : null}
      {error ? <View style={{ paddingHorizontal: 16, paddingTop: 12 }}><Notice tone="bad" text={error} /></View> : null}
      {items === null && !error ? <ActivityIndicator style={{ marginTop: 48 }} color={colors.accent} size="large" /> : (
        <FlatList
          data={items ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 32, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[colors.accent]} />}
          ListEmptyComponent={error ? undefined : <View style={s.empty}><Text style={s.emptyTitle}>Todo al día</Text><Text style={s.emptyText}>No hay solicitudes esperando decisión.</Text></View>}
          renderItem={({ item }) => (
            <Pressable onPress={() => onOpen(item.id)} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
              <View style={s.cardTop}>
                <Text style={s.name} numberOfLines={1}>{item.customerName}</Text>
                {item.status === "documents_requested" ? <Pill text="Documentos pedidos" tone="warn" /> : <Pill text="Pendiente" tone="info" />}
              </View>
              <Text style={s.device} numberOfLines={1}>{item.device}</Text>
              <View style={s.cardBottom}>
                <Text style={s.price}>{money(item.salePrice)}</Text>
                {item.installment ? <Text style={s.installment}>{money(item.installment)} {frequencyLabel(item.frequency)}{item.installmentCount ? ` × ${item.installmentCount}` : ""}</Text> : null}
              </View>
              <Text style={s.meta}>{dateTime(item.createdAt)}{item.sellerName ? ` · ${item.sellerName}` : ""}</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: colors.navy, paddingTop: 52, paddingBottom: 16, paddingHorizontal: 16, flexDirection: "row", alignItems: "center" },
  title: { color: "#fff", fontSize: 22, fontWeight: "800" },
  sub: { color: "#BFD3F2", fontSize: 13, marginTop: 2 },
  logout: { color: "#fff", fontSize: 15, fontWeight: "700" },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: colors.line },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { fontSize: 17, fontWeight: "800", color: colors.ink, flex: 1 },
  device: { fontSize: 14, color: colors.secondary, marginTop: 4 },
  cardBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 10, gap: 8 },
  price: { fontSize: 18, fontWeight: "800", color: colors.ink },
  installment: { fontSize: 13, color: colors.muted },
  meta: { fontSize: 12, color: colors.muted, marginTop: 8 },
  update: { backgroundColor: colors.accent, borderRadius: 14, padding: 14, marginBottom: 8 },
  updateTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  updateText: { color: "#E6F0FF", fontSize: 13, marginTop: 2 },
  empty: { alignItems: "center", marginTop: 80 },
  emptyTitle: { fontSize: 20, fontWeight: "800", color: colors.ink },
  emptyText: { fontSize: 15, color: colors.muted, marginTop: 6 },
});
