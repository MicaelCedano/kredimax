import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, Text, View, useWindowDimensions } from "react-native";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { bootstrap, configureApi, logout } from "./src/api";
import { resetSeen, stopBackgroundChecks } from "./src/background";
import { clearOpenedDocuments } from "./src/documents";
import { applicationIdFrom, enablePush } from "./src/push";
import { refreshEarningsWidget } from "./src/widget/task-handler";
import { clearHomeCache, HomeScreen } from "./src/screens/HomeScreen";
import { UpdateBanner } from "./src/UpdateBanner";
import { DetailScreen } from "./src/screens/DetailScreen";
import { clearListCache, ListScreen } from "./src/screens/ListScreen";
import { clearCollectionsCache, CollectionsScreen } from "./src/screens/CollectionsScreen";
import { CustomerScreen } from "./src/screens/CustomerScreen";
import { clearCustomersCache, CustomersScreen } from "./src/screens/CustomersScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import type { Session } from "./src/storage";
import { BottomNav, MoreMenu, Topbar, type Tab } from "./src/Shell";
import { ThemeProvider, useTheme } from "./src/theme";

export default function App() {
  return <SafeAreaProvider><ThemeProvider><Main /></ThemeProvider></SafeAreaProvider>;
}

function clearCaches() { clearListCache(); clearHomeCache(); clearCustomersCache(); clearCollectionsCache(); }

function Main() {
  const { c, dark } = useTheme();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [serverUrl, setServerUrlState] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [tab, setTab] = useState<Tab>("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [company, setCompany] = useState("KrediMax");
  const [pushState, setPushState] = useState("unavailable");
  const pushToken = useRef<string | null>(null);
  const { width } = useWindowDimensions();
  const wide = width >= 600; // plegable abierto, tableta o teléfono en horizontal
  const lastResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    bootstrap().then(({ session: stored, serverUrl: url }) => {
      configureApi({ session: stored, serverUrl: url, onExpired: () => { refreshEarningsWidget(); clearCaches(); setSession(null); setOpenId(null); setCustomerId(null); setPending(0); } });
      setSession(stored); setServerUrlState(url); setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!session) return;
    enablePush().then((status) => { pushToken.current = status.token; setPushState(status.state); });
  }, [session]);

  // El widget se pone al día al entrar y cada vez que se abre la app; solo, Android lo actualiza cada ~30 minutos.
  useEffect(() => {
    if (!session) return;
    refreshEarningsWidget();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") refreshEarningsWidget(); });
    return () => sub.remove();
  }, [session]);

  // Tocar el aviso abre directamente la solicitud (también si la app estaba cerrada).
  useEffect(() => {
    if (!lastResponse || !session) return;
    // Aviso de una sola solicitud: abre esa solicitud. Aviso agrupado (varias nuevas): abre la lista.
    setMenuOpen(false); setCustomerId(null); setTab("requests"); setOpenId(applicationIdFrom(lastResponse));
  }, [lastResponse, session]);

  // Atrás: de la ficha a donde estaba, de una sección a Inicio, y luego sale de la app.
  useEffect(() => {
    if (!session || (tab === "home" && !openId && !customerId)) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (customerId) setCustomerId(null); else if (openId) setOpenId(null); else setTab("home"); return true; });
    return () => sub.remove();
  }, [session, openId, customerId, tab]);

  const signOut = useCallback(() => {
    Alert.alert("Cerrar sesión", "¿Quieres salir de Kredimax ADM en este teléfono?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: async () => { await logout(pushToken.current); await stopBackgroundChecks(); await resetSeen(); clearCaches(); clearOpenedDocuments(); setSession(null); refreshEarningsWidget(); setOpenId(null); setCustomerId(null); setPending(0); } },
    ]);
  }, []);

  const selectTab = useCallback((next: Tab) => { setOpenId(null); setCustomerId(null); setTab(next); }, []);
  const openRequest = useCallback((id: string) => { setCustomerId(null); setTab("requests"); setOpenId(id); }, []);
  const done = (message: string) => { setOpenId(null); Alert.alert("Listo", message); };

  if (!ready) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: c.canvas }}><ActivityIndicator color={c.accent} size="large" /></View>;
  if (!session) return <><StatusBar style={dark ? "light" : "dark"} /><LoginScreen initialServer={serverUrl} onLoggedIn={(next) => { setTab("home"); setSession(next); }} /></>;
  const openMenu = () => setMenuOpen(true);
  const list = <ListScreen pushState={pushState} onOpen={setOpenId} onPending={setPending} selectedId={wide ? openId : null} />;
  const detail = openId ? <DetailScreen key={openId} id={openId} embedded={wide} onBack={() => setOpenId(null)} onDone={done} onCustomer={setCustomerId} /> : null;
  const customerBeside = wide && tab === "customers"; // en pantallas anchas la ficha va al lado de la lista
  const customer = customerId ? <CustomerScreen key={customerId} id={customerId} embedded={wide} onBack={() => setCustomerId(null)} /> : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Topbar name={session.name} onMenu={openMenu} onLogout={signOut} />
      <UpdateBanner />
      <View style={{ flex: 1 }}>
        {/* Debajo de la ficha de un cliente la pantalla sigue montada: al volver conserva la búsqueda y la posición. */}
        <View style={customer && !customerBeside ? { display: "none" } : { flex: 1 }}>
          {tab === "home" ? <HomeScreen onRequests={() => selectTab("requests")} onOpenRequest={openRequest} onCustomers={() => selectTab("customers")} onCollections={() => selectTab("collections")} onCompany={setCompany} onPending={setPending} wide={wide} />
            : tab === "collections" ? <CollectionsScreen onCustomer={setCustomerId} />
            : tab === "customers" ? (wide ? <Split list={<CustomersScreen onOpen={setCustomerId} selectedId={customerId} />} detail={customer} empty="Elige un cliente para ver su ficha" /> : <CustomersScreen onOpen={setCustomerId} />)
            : wide ? <Split list={list} detail={detail} empty="Elige una solicitud para ver el detalle" /> : detail ?? list}
        </View>
        {customer && !customerBeside ? customer : null}
        {wide || (!openId && !customerId) ? <BottomNav tab={tab} pending={pending} onTab={selectTab} menuOpen={menuOpen} onMenu={openMenu} /> : null}
      </View>
      <MoreMenu visible={menuOpen} session={session} company={company} tab={tab} onTab={selectTab} onClose={() => setMenuOpen(false)} onLogout={signOut} />
    </View>
  );
}

function Split({ list, detail, empty }: { list: ReactNode; detail: ReactNode; empty: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, flexDirection: "row" }}>
      <View style={{ flex: 2, borderRightWidth: 1, borderRightColor: c.line }}>{list}</View>
      <View style={{ flex: 3 }}>{detail ?? <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text style={{ color: c.muted, fontSize: 14 }}>{empty}</Text></View>}</View>
    </View>
  );
}
