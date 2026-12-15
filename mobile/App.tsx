import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Pressable, Text, View, useWindowDimensions } from "react-native";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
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
import { colors } from "./src/theme";

export default function App() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [serverUrl, setServerUrlState] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<"home" | "requests">("home");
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
    setTab("requests"); setOpenId(applicationIdFrom(lastResponse));
  }, [lastResponse, session]);

  useEffect(() => {
    if (!openId || wide) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setOpenId(null); return true; });
    return () => sub.remove();
  }, [openId, wide]);

  const signOut = useCallback(() => {
    Alert.alert("Cerrar sesión", "¿Quieres salir de Kredimax en este teléfono?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: async () => { await logout(pushToken.current); await stopBackgroundChecks(); await resetSeen(); clearListCache(); clearHomeCache(); setSession(null); refreshEarningsWidget(); setOpenId(null); } },
    ]);
  }, []);

  if (!ready) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.navy }}><ActivityIndicator color="#fff" size="large" /></View>;
  return (
    <>
      <StatusBar style="light" />
      {!session ? <LoginScreen initialServer={serverUrl} onLoggedIn={setSession} />
        : openId && !wide ? <DetailScreen key={openId} id={openId} onBack={() => setOpenId(null)} onDone={(message) => { setOpenId(null); Alert.alert("Listo", message); }} />
        : (
          <View style={{ flex: 1 }}>
            <UpdateBanner />
            <View style={{ flex: 1 }}>
              {tab === "home" ? <HomeScreen name={session.name} onLogout={signOut} wide={wide} /> : wide ? (
                <View style={{ flex: 1, flexDirection: "row" }}>
                  <View style={{ flex: 2, borderRightWidth: 1, borderRightColor: colors.line }}>
                    <ListScreen name={session.name} pushState={pushState} onOpen={setOpenId} onLogout={signOut} selectedId={openId} />
                  </View>
                  <View style={{ flex: 3 }}>
                    {openId
                      ? <DetailScreen key={openId} id={openId} onBack={() => setOpenId(null)} onDone={(message) => { setOpenId(null); Alert.alert("Listo", message); }} />
                      : <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas }}><Text style={{ color: colors.muted, fontSize: 16 }}>Elige una solicitud para ver el detalle</Text></View>}
                  </View>
                </View>
              ) : <ListScreen name={session.name} pushState={pushState} onOpen={setOpenId} onLogout={signOut} />}
            </View>
            <View style={{ flexDirection: "row", backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line, paddingBottom: 12 }}>
              {([["home", "Inicio"], ["requests", "Solicitudes"]] as const).map(([key, label]) => (
                <Pressable key={key} onPress={() => setTab(key)} style={{ flex: 1, paddingVertical: 14, alignItems: "center" }}>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: tab === key ? colors.accent : colors.muted }}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
    </>
  );
}
