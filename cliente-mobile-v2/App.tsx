import React, { useEffect, useState, useRef } from "react";
import {
  View,
  ScrollView,
  Pressable,
  RefreshControl,
  BackHandler,
  Linking,
  useColorScheme,
  KeyboardAvoidingView,
  AppState,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Manrope_500Medium } from "@expo-google-fonts/manrope/500Medium";
import { Manrope_800ExtraBold } from "@expo-google-fonts/manrope/800ExtraBold";
import House from "lucide-react-native/icons/house";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Wallet from "lucide-react-native/icons/wallet";
import ReceiptText from "lucide-react-native/icons/receipt-text";
import UserRound from "lucide-react-native/icons/user-round";
import Sun from "lucide-react-native/icons/sun";
import Moon from "lucide-react-native/icons/moon";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import {
  Theme,
  light,
  dark,
  T,
  Button,
  between,
  logo,
  Skeleton,
  PagoSheet,
} from "./ui";
import { Inicio, Cuotas, Todas, Pagar, Perfil, Historial } from "./Screens";
import { Auth } from "./Auth";
import { api, ErrorPortal } from "./api";
import { session, recibo } from "./device";
import { recordatorios, type Recordatorios } from "./recordatorios";
import {
  diaRD,
  dinero,
  fecha,
  mensaje,
  mensajeAbono,
  asesorNombre,
  type Resumen,
  type Pago,
  type Equipo,
  type Cuota,
} from "./model";
const tabs = [
  ["Inicio", House],
  ["Cuotas", CalendarDays],
  ["Pagar", Wallet],
  ["Historial", ReceiptText],
  ["Perfil", UserRound],
] as const;
type Page = (typeof tabs)[number][0] | "Calendario" | "Clave";
export default function App() {
  const [fonts, fontError] = useFonts({
    Medium: Manrope_500Medium,
    Extra: Manrope_800ExtraBold,
  });
  const system = useColorScheme();
  const [override, toggle] = useState<boolean>();
  const night = override ?? system === "dark";
  const t = night ? dark : light;
  const [token, setToken] = useState<string | null>(null),
    [forced, force] = useState(false),
    [r, data] = useState<Resumen>(),
    [asking, ask] = useState<{ eq: Equipo; c?: Cuota }>();
  const [page, setPage] = useState<Page>("Inicio"),
    [id, select] = useState<string>(),
    [hoy, today] = useState(diaRD());
  const [busy, loading] = useState(true),
    [active, downloading] = useState(""),
    [error, fail] = useState(""),
    [notice, notify] = useState(""),
    [avisos, setAvisos] = useState<Recordatorios>("no-disponible");
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [boot, starting] = useState(true);
  const lock = useRef(false);
  function go(p: Page, loan?: string) {
    setPage(p);
    select(loan);
    fail("");
    notify("");
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function reset() {
    setToken(null);
    force(false);
    data(undefined);
    go("Inicio");
  }
  async function run(work: () => Promise<void>, download = "") {
    if (lock.current) return;
    lock.current = true;
    fail("");
    notify("");
    if (download) downloading(download);
    else loading(true);
    try {
      await work();
    } catch (err) {
      if (err instanceof ErrorPortal && err.status === 401) {
        reset();
        await session
          .clear()
          .catch(() => fail("No se pudo borrar la sesión local."));
      }
      if (err instanceof ErrorPortal && err.reason === "must-change") {
        force(true);
        data(undefined);
      } else
        fail(
          err instanceof ErrorPortal
            ? err.message
            : "No pudimos completar la operación. Inténtalo de nuevo.",
        );
      scroll.current?.scrollTo({ y: 0 });
    } finally {
      loading(false);
      downloading("");
      lock.current = false;
    }
  }
  async function load(key: string) {
    const nuevo = await api.resumen(key);
    data(nuevo);
    today(diaRD());
    // Los recordatorios nunca estorban: si fallan, la app sigue igual.
    void recordatorios
      .actualizar(nuevo)
      .catch(() => undefined)
      .finally(verAvisos);
  }
  function verAvisos() {
    recordatorios.estado().then(setAvisos, () => undefined);
  }
  async function cambiarAvisos(activar: boolean) {
    try {
      await (activar ? recordatorios.activar() : recordatorios.apagar());
      if (activar && r) await recordatorios.actualizar(r);
    } catch {
      fail("No pudimos cambiar los recordatorios. Inténtalo de nuevo.");
    }
    verAvisos();
  }
  useEffect(() => {
    void run(async () => {
      const key = await session.read();
      if (key) {
        setToken(key);
        await load(key);
      }
    }).finally(() => starting(false));
    const tick = () => today(diaRD());
    const timer = setInterval(tick, 60000);
    const sub = AppState.addEventListener("change", (state) => {
      tick();
      // Puede volver de los ajustes del teléfono con el permiso cambiado.
      if (state === "active") verAvisos();
    });
    const soltar = recordatorios.alTocar(() => {
      go("Inicio");
      void run(async () => {
        const key = await session.read();
        if (key) await load(key);
      });
    });
    return () => {
      clearInterval(timer);
      sub.remove();
      soltar();
    };
  }, []);
  function back() {
    if (page === "Inicio") return false;
    if (!lock.current)
      go(
        page === "Calendario"
          ? "Cuotas"
          : page === "Clave"
            ? "Perfil"
            : "Inicio",
      );
    return true;
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", back);
    return () => sub.remove();
  });
  function logout() {
    void run(async () => {
      const old = token;
      await session.clear();
      await recordatorios.olvidar().catch(() => undefined);
      reset();
      if (old)
        void api
          .salir(old)
          .catch(() =>
            fail(
              "Sesión cerrada en este dispositivo. No pudimos avisar al servidor.",
            ),
          );
    });
  }
  function submit(cedula: string, password: string, next: string) {
    void run(async () => {
      if (!token) {
        const auth = await api.login(cedula, password);
        await session.save(auth.token);
        setToken(auth.token);
        force(auth.mustChange);
        if (!auth.mustChange) await load(auth.token);
      } else {
        await api.clave(token, password, next);
        force(false);
        go(forced ? "Inicio" : "Perfil");
        notify("Tu clave se actualizó.");
        if (!r) await load(token);
      }
    });
  }
  function download(p: Pago, share: boolean) {
    if (token)
      void run(
        async () => recibo(await api.enlace(token, p.id), share),
        p.id + share,
      );
  }
  function send(text: string) {
    if (!r) return;
    if (!/^\d{8,15}$/.test(r.pay.whatsapp))
      return fail("El número de pagos no está disponible.");
    Linking.openURL(
      "https://wa.me/" + r.pay.whatsapp + "?text=" + encodeURIComponent(text),
    ).catch(() =>
      fail("No pudimos abrir WhatsApp. Contacta al " + r.pay.display),
    );
  }
  function quote(eq: Equipo, c: Cuota) {
    if (r) ask({ eq, c });
  }
  function abono(eq: Equipo) {
    if (r) ask({ eq });
  }
  const refresh = () => token && run(() => load(token));
  const auth = !token || forced || page === "Clave";
  const e = r?.loans.find((l) => l.id === id);
  const pay = (loan: string) => go("Pagar", loan);
  const Toggle = night ? Sun : Moon;
  return (
    <SafeAreaProvider>
      <Theme.Provider value={t}>
        <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
          <StatusBar style={night ? "light" : "dark"} />
          <KeyboardAvoidingView
            behavior="padding"
            style={{
              flex: 1,
              width: "100%",
              maxWidth: 580,
              alignSelf: "center",
            }}
          >
            {!fonts && !fontError ? (
              <Skeleton />
            ) : (
              <>
                <View
                  style={{
                    ...between,
                    paddingHorizontal: 20,
                    paddingVertical: 10,
                  }}
                >
                  {auth ? (
                    <View />
                  ) : page === "Inicio" ? (
                    <View
                      style={{
                        backgroundColor: "#062653",
                        borderRadius: 12,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                      }}
                    >
                      {logo}
                    </View>
                  ) : (
                    <View style={{ ...between }}>
                      {page === "Calendario" && (
                        <Pressable
                          accessibilityLabel="Volver"
                          hitSlop={12}
                          onPress={back}
                        >
                          <ArrowLeft color={t.ink} />
                        </Pressable>
                      )}
                      <T size={24} bold>
                        {page === "Historial" ? "Historial de pagos" : page}
                      </T>
                    </View>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={night ? "Modo claro" : "Modo oscuro"}
                    onPress={() => toggle(!night)}
                    style={{
                      padding: 11,
                      borderRadius: 24,
                      backgroundColor: t.card,
                    }}
                  >
                    <Toggle color={t.ink} size={21} />
                  </Pressable>
                </View>
                <ScrollView
                  ref={scroll}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{
                    paddingHorizontal: 20,
                    paddingVertical: 12,
                    gap: 16,
                    paddingBottom: 36,
                  }}
                  refreshControl={
                    token && !auth ? (
                      <RefreshControl
                        refreshing={busy && !!r}
                        onRefresh={() => void refresh()}
                      />
                    ) : undefined
                  }
                >
                  {!!error && (
                    <View
                      accessibilityRole="alert"
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        backgroundColor: t.rose,
                      }}
                    >
                      <T color={t.red}>{error}</T>
                    </View>
                  )}
                  {!!notice && <T color={t.green}>{notice}</T>}
                  {boot ? (
                    <Skeleton />
                  ) : auth ? (
                    <Auth
                      key={!token ? "login" : "change"}
                      login={!token}
                      forced={forced}
                      busy={busy}
                      submit={submit}
                      cancel={forced ? logout : back}
                    />
                  ) : !r ? (
                    busy ? (
                      <Skeleton />
                    ) : (
                      <>
                        <Button
                          label="Reintentar"
                          onPress={() => void refresh()}
                        />
                        <Button
                          label="Cerrar sesión"
                          tone="plain"
                          onPress={logout}
                        />
                      </>
                    )
                  ) : page === "Inicio" ? (
                    <Inicio
                      r={r}
                      hoy={hoy}
                      pay={pay}
                      all={() => go("Cuotas")}
                      quote={quote}
                      abono={abono}
                      avisos={avisos}
                      cambiarAvisos={cambiarAvisos}
                    />
                  ) : page === "Cuotas" ? (
                    <Cuotas
                      r={r}
                      hoy={hoy}
                      pay={pay}
                      open={(loan) => go("Calendario", loan)}
                    />
                  ) : page === "Calendario" ? (
                    e ? (
                      <Todas
                        key={e.id}
                        e={e}
                        hoy={hoy}
                        pay={pay}
                        quote={quote}
                        abono={abono}
                      />
                    ) : (
                      <T>Equipo no disponible.</T>
                    )
                  ) : page === "Pagar" ? (
                    <Pagar
                      r={r}
                      hoy={hoy}
                      id={id}
                      select={select}
                      send={send}
                      abono={abono}
                    />
                  ) : page === "Historial" ? (
                    <Historial r={r} active={active} download={download} />
                  ) : (
                    <Perfil
                      r={r}
                      change={() => go("Clave")}
                      logout={logout}
                      avisos={avisos}
                      cambiarAvisos={cambiarAvisos}
                    />
                  )}
                </ScrollView>
                {!auth && r && (
                  <View
                    style={{
                      flexDirection: "row",
                      backgroundColor: t.card,
                      borderTopWidth: 1,
                      borderColor: t.line,
                      paddingVertical: 8,
                    }}
                  >
                    {tabs.map(([name, Icon]) => {
                      const selected =
                        page === name ||
                        (page === "Calendario" && name === "Cuotas");
                      const color = selected ? t.blue : t.sub;
                      return (
                        <Pressable
                          accessibilityRole="tab"
                          accessibilityState={{ selected }}
                          key={name}
                          onPress={() => go(name)}
                          style={{ flex: 1, alignItems: "center", gap: 3 }}
                        >
                          <View
                            style={{
                              backgroundColor: selected
                                ? t.tint
                                : "transparent",
                              paddingHorizontal: 14,
                              paddingVertical: 5,
                              borderRadius: 20,
                            }}
                          >
                            <Icon
                              color={color}
                              size={22}
                              strokeWidth={selected ? 2.6 : 2}
                            />
                          </View>
                          <T size={11} bold color={color}>
                            {name}
                          </T>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
        {r && asking ? (
          <PagoSheet
            open
            title={
              asking.c ? "Pagar cuota " + asking.c.sequence : "Abonar a capital"
            }
            amount={asking.c ? dinero(asking.c.remaining) : undefined}
            date={asking.c ? fecha(asking.c.dueDate) : undefined}
            note={
              asking.c
                ? "Te llevamos al WhatsApp para coordinar el pago con " +
                  (asesorNombre(r) ?? "KrediMax") +
                  "."
                : "Adelanta dinero a tu deuda y baja el interés que te queda por pagar. El abono se aplica solo los días 15 y 30, y tus cuotas restantes se recalculan. Te llevamos al WhatsApp para coordinarlo con " +
                  (asesorNombre(r) ?? "KrediMax") +
                  "."
            }
            confirmLabel={asking.c ? undefined : "Sí, quiero abonar"}
            cancel={() => ask(undefined)}
            confirm={() => {
              const { eq, c } = asking;
              ask(undefined);
              send(c ? mensaje(r, eq, c) : mensajeAbono(r, eq));
            }}
          />
        ) : null}
      </Theme.Provider>
    </SafeAreaProvider>
  );
}
