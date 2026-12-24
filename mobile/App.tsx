import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Text, View, useWindowDimensions } from "react-native";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { bootstrap, configureApi, logout } from "./src/api";
import { resetSeen, stopBackgroundChecks } from "./src/background";
import { applicationIdFrom, enablePush } from "./src/push";
import { refreshEarningsWidget } from "./src/widget/task-handler";
import { clearHomeCache, HomeScreen } from "./src/screens/HomeScreen";
import { UpdateBanner } from "./src/UpdateBanner";
import { DetailScreen } from "./src/screens/DetailScreen";
import { clearListCache, ListScreen } from "./src/screens/ListScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import type { Session } from "./src/storage";
import { BottomNav, MoreMenu, Topbar, type Tab } from "./src/Shell";
import { ThemeProvider, useTheme } from "./src/theme";

export default function App() {
  return <SafeAreaProvider><ThemeProvider><Main /></ThemeProvider></SafeAreaProvider>;
}

function Main() {
  const { c, dark } = useTheme();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [serverUrl, setServerUrlState] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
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
      configureApi({ session: stored, serverUrl: url, onExpired: () => { refreshEarningsWidget(); clearListCache(); clearHomeCache(); setSession(null); setOpenId(null); } });
      setSession(stored); setServerUrlState(url); setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!session) return;
    enablePush().then((status) => { pushToken.current = status.token; setPushState(status.state); });
  }, [session]);

  // Tocar el aviso abre directamente la solicitud (también si la app estaba cerrada).
  useEffect(() => {
    if (!lastResponse || !session) return;
    // Aviso de una sola solicitud: abre esa solicitud. Aviso agrupado (varias nuevas): abre la lista.
    setMenuOpen(false); setTab("requests"); setOpenId(applicationIdFrom(lastResponse));
  }, [lastResponse, session]);

  // Atrás: de la ficha a la lista, y de Solicitudes a Inicio, antes de salir de la app.
  useEffect(() => {
    if (!session || (tab === "home" && !openId)) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (openId) setOpenId(null); else setTab("home"); return true; });
    return () => sub.remove();
  }, [session, openId, tab]);

  const signOut = useCallback(() => {
    Alert.alert("Cerrar sesión", "¿Quieres salir de KrediMax en este teléfono?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: async () => { await logout(pushToken.current); await stopBackgroundChecks(); await resetSeen(); clearListCache(); clearHomeCache(); setSession(null); refreshEarningsWidget(); setOpenId(null); } },
    ]);
  }, []);

  const selectTab = useCallback((next: Tab) => { setOpenId(null); setTab(next); }, []);
  const done = (message: string) => { setOpenId(null); Alert.alert("Listo", message); };

  if (!ready) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: c.canvas }}><ActivityIndicator color={c.accent} size="large" /></View>;
  if (!session) return <><StatusBar style={dark ? "light" : "dark"} /><LoginScreen initialServer={serverUrl} onLoggedIn={(next) => { setTab("home"); setSession(next); }} /></>;
  const openMenu = () => setMenuOpen(true);
  const list = <ListScreen pushState={pushState} onOpen={setOpenId} selectedId={wide ? openId : null} />;
  const detail = openId ? <DetailScreen key={openId} id={openId} embedded={wide} onBack={() => setOpenId(null)} onDone={done} /> : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Topbar name={session.name} onMenu={openMenu} onLogout={signOut} />
      <UpdateBanner />
      <View style={{ flex: 1 }}>
        {tab === "home" ? <HomeScreen onRequests={() => selectTab("requests")} onCompany={setCompany} wide={wide} /> : wide ? (
          <View style={{ flex: 1, flexDirection: "row" }}>
            <View style={{ flex: 2, borderRightWidth: 1, borderRightColor: c.line }}>{list}</View>
            <View style={{ flex: 3 }}>{detail ?? <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text style={{ color: c.muted, fontSize: 14 }}>Elige una solicitud para ver el detalle</Text></View>}</View>
          </View>
        ) : detail ?? list}
        {wide || !openId ? <BottomNav tab={tab} onTab={selectTab} menuOpen={menuOpen} onMenu={openMenu} /> : null}
      </View>
      <MoreMenu visible={menuOpen} session={session} company={company} tab={tab} onTab={selectTab} onClose={() => setMenuOpen(false)} onLogout={signOut} />
    </View>
  );
}
