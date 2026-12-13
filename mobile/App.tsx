import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, View } from "react-native";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { bootstrap, configureApi, logout } from "./src/api";
import { resetSeen, stopBackgroundChecks } from "./src/background";
import { applicationIdFrom, enablePush } from "./src/push";
import { refreshEarningsWidget } from "./src/widget/task-handler";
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
  const [pushState, setPushState] = useState("unavailable");
  const pushToken = useRef<string | null>(null);
  const lastResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    bootstrap().then(({ session: stored, serverUrl: url }) => {
      configureApi({ session: stored, serverUrl: url, onExpired: () => { refreshEarningsWidget(); clearListCache(); setSession(null); setOpenId(null); } });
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
    setOpenId(applicationIdFrom(lastResponse));
  }, [lastResponse, session]);

  useEffect(() => {
    if (!openId) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setOpenId(null); return true; });
    return () => sub.remove();
  }, [openId]);

  const signOut = useCallback(() => {
    Alert.alert("Cerrar sesión", "¿Quieres salir de Kredimax en este teléfono?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: async () => { await logout(pushToken.current); await stopBackgroundChecks(); await resetSeen(); clearListCache(); setSession(null); refreshEarningsWidget(); setOpenId(null); } },
    ]);
  }, []);

  if (!ready) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.navy }}><ActivityIndicator color="#fff" size="large" /></View>;
  return (
    <>
      <StatusBar style="light" />
      {!session ? <LoginScreen initialServer={serverUrl} onLoggedIn={setSession} />
        : openId ? <DetailScreen key={openId} id={openId} onBack={() => setOpenId(null)} onDone={(message) => { setOpenId(null); Alert.alert("Listo", message); }} />
        : <ListScreen name={session.name} pushState={pushState} onOpen={setOpenId} onLogout={signOut} />}
    </>
  );
}
