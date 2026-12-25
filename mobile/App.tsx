import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, Keyboard, Text, useWindowDimensions, View } from "react-native";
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
import { CatalogScreen } from "./src/screens/CatalogScreen";
import { LoanScreen } from "./src/screens/LoanScreen";
import { LoansScreen } from "./src/screens/LoansScreen";
import { NoticesScreen } from "./src/screens/NoticesScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { QuoteScreen } from "./src/screens/QuoteScreen";
import { ReceiptScreen } from "./src/screens/ReceiptScreen";
import { ReceiptsScreen } from "./src/screens/ReceiptsScreen";
import { ReportsScreen } from "./src/screens/ReportsScreen";
import { NavContext, type Sheet } from "./src/nav";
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
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [pending, setPending] = useState(0);
  const [tab, setTab] = useState<Tab>("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [company, setCompany] = useState("KrediMax");
  const [pushState, setPushState] = useState("unavailable");
  const pushToken = useRef<string | null>(null);
  const { width } = useWindowDimensions();
  const wide = width >= 600; // plegable abierto, tableta o teléfono en horizontal
  const handledResponse = useRef<Notifications.NotificationResponse | null>(null);
  const lastResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    bootstrap().then(({ session: stored, serverUrl: url }) => {
      configureApi({ session: stored, serverUrl: url, onExpired: () => { refreshEarningsWidget(); clearCaches(); setSession(null); setOpenId(null); setSheets([]); setPending(0); } });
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
    if (!lastResponse || !session || lastResponse === handledResponse.current) return;
    handledResponse.current = lastResponse; // la sesión también cambia al guardar el perfil: el mismo aviso no se abre dos veces
    // Aviso de una sola solicitud: abre esa solicitud. Aviso agrupado (varias nuevas): abre la lista.
    setMenuOpen(false); setSheets([]); setTab("requests"); setOpenId(applicationIdFrom(lastResponse));
  }, [lastResponse, session]);

  // Atrás: de la ficha a donde estaba, de una sección a Inicio, y luego sale de la app.
  // Al cerrar el teclado se suelta el campo; si no, Android lo vuelve a abrir al regresar de otra ficha.
  useEffect(() => { const sub = Keyboard.addListener("keyboardDidHide", () => Keyboard.dismiss()); return () => sub.remove(); }, []);
  useEffect(() => {
    if (!session || (tab === "home" && !openId && !sheets.length)) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (sheets.length) setSheets(sheets.slice(0, -1)); else if (openId) setOpenId(null); else setTab("home"); return true; });
    return () => sub.remove();
  }, [session, openId, sheets, tab]);

  const endSession = useCallback(async () => {
    await logout(pushToken.current); await stopBackgroundChecks(); await resetSeen(); clearCaches(); clearOpenedDocuments(); setSession(null); refreshEarningsWidget(); setOpenId(null); setSheets([]); setPending(0);
  }, []);
  const signOut = useCallback(() => {
    Alert.alert("Cerrar sesión", "¿Quieres salir de Kredimax ADM en este teléfono?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: endSession },
    ]);
  }, [endSession]);

  const selectTab = useCallback((next: Tab) => { setOpenId(null); setSheets([]); setTab(next); }, []);
  const openRequest = useCallback((id: string) => { setSheets([]); setTab("requests"); setOpenId(id); }, []);
  const open = useCallback((sheet: Sheet) => setSheets((current) => [...current, sheet]), []);
  const openCustomer = useCallback((id: string) => open({ kind: "customer", id }), [open]);
  const back = useCallback(() => setSheets((current) => current.slice(0, -1)), []);
  const nav = useMemo(() => ({ open }), [open]);
  const done = (message: string) => { setOpenId(null); Alert.alert("Listo", message); };

  if (!ready) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: c.canvas }}><ActivityIndicator color={c.accent} size="large" /></View>;
  if (!session) return <><StatusBar style={dark ? "light" : "dark"} /><LoginScreen initialServer={serverUrl} onLoggedIn={(next) => { setTab("home"); setSession(next); }} /></>;
  const openMenu = () => setMenuOpen(true);
  const list = <ListScreen pushState={pushState} onOpen={setOpenId} onPending={setPending} selectedId={wide ? openId : null} />;
  const detail = openId ? <DetailScreen key={openId} id={openId} embedded={wide} onBack={() => setOpenId(null)} onDone={done} onCustomer={openCustomer} /> : null;
  // En pantallas anchas la ficha va al lado de su lista; en las demás secciones ocupa toda la pantalla.
  const beside = wide && (tab === "customers" || tab === "loans" || tab === "receipts");
  const selected = beside ? sheets[0]?.id ?? null : null;
  // Todas las fichas abiertas siguen montadas: al volver conservan la posición y lo escrito.
  const stack = sheets.length ? sheets.map((sheet, index) => (
    <View key={`${index}-${sheet.kind}-${sheet.id}`} style={index === sheets.length - 1 ? { flex: 1 } : { display: "none" }}>
      {sheet.kind === "customer" ? <CustomerScreen id={sheet.id} embedded={wide} onBack={back} />
        : sheet.kind === "loan" ? <LoanScreen id={sheet.id} embedded={wide} onBack={back} />
        : sheet.kind === "receipt" ? <ReceiptScreen id={sheet.id} embedded={wide} onBack={back} />
        : <ReceiptsScreen customerId={sheet.id} embedded={wide} onBack={back} />}
    </View>
  )) : null;
  const openFromList = beside ? (id: string) => setSheets([{ kind: "customer", id }]) : openCustomer;
  const listNav = beside ? { open: (sheet: Sheet) => setSheets([sheet]) } : nav; // tocar otra fila reemplaza la ficha de al lado
  const section = tab === "customers" ? <CustomersScreen onOpen={openFromList} selectedId={selected} /> : tab === "loans" ? <LoansScreen selectedId={selected} /> : tab === "receipts" ? <ReceiptsScreen selectedId={selected} /> : null;
  return (
    <NavContext.Provider value={nav}><View style={{ flex: 1, backgroundColor: c.canvas }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Topbar name={session.name} onMenu={openMenu} onLogout={signOut} />
      <UpdateBanner />
      <View style={{ flex: 1 }}>
        {/* Debajo de una ficha la sección sigue montada: al volver conserva la búsqueda y la posición. */}
        <View style={stack && !beside ? { display: "none" } : { flex: 1 }}>
          {tab === "home" ? <HomeScreen onRequests={() => selectTab("requests")} onOpenRequest={openRequest} onCustomers={() => selectTab("customers")} onCollections={() => selectTab("collections")} onCompany={setCompany} onPending={setPending} wide={wide} />
            : tab === "requests" ? (wide ? <Split list={list} detail={detail} empty="Elige una solicitud para ver el detalle" /> : detail ?? list)
            : tab === "collections" ? <CollectionsScreen onCustomer={openCustomer} />
            : tab === "quote" ? <QuoteScreen /> : tab === "notices" ? <NoticesScreen /> : tab === "catalog" ? <CatalogScreen /> : tab === "reports" ? <ReportsScreen />
            : tab === "profile" ? <ProfileScreen onSession={setSession} onPasswordChanged={endSession} />
            : beside ? <Split list={<NavContext.Provider value={listNav}>{section}</NavContext.Provider>} detail={stack} empty={tab === "customers" ? "Elige un cliente para ver su ficha" : tab === "loans" ? "Elige un financiamiento para ver su estado de cuenta" : "Elige un voucher para verlo"} /> : section}
        </View>
        {beside ? null : stack}
        {wide || (!openId && !sheets.length) ? <BottomNav tab={tab} pending={pending} onTab={selectTab} menuOpen={menuOpen} onMenu={openMenu} /> : null}
      </View>
      <MoreMenu visible={menuOpen} session={session} company={company} tab={tab} onTab={selectTab} onClose={() => setMenuOpen(false)} onLogout={signOut} />
    </View></NavContext.Provider>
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
