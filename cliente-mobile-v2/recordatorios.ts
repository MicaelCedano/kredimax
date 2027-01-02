import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { api } from "./api";
import { session } from "./device";
import {
  avisados,
  avisos,
  avisoVigente,
  type Enviados,
  type Resumen,
} from "./model";

// Recordatorios de cuota sin Firebase: el sistema despierta la app cada pocas horas, la app pregunta al
// servidor qué cuotas siguen sin saldar y solo entonces muestra el aviso. No se dejan avisos puestos para
// días después: si el cliente paga y el teléfono no lo sabe, le recordaría algo ya pagado. La única espera
// es la de la noche, hasta las 8 a. m. Si no se puede consultar el servidor, no se avisa.
const TAREA = "kredimax-recordar-cuotas";
const CANAL = "cuotas";
const ELECCION = "kredimax.v2.avisos";
const ENVIADOS = "kredimax.v2.avisos.enviados";
const disponible = Platform.OS !== "web";

export type Recordatorios =
  "no-disponible" | "preguntar" | "activos" | "apagados" | "bloqueados";

if (disponible) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  TaskManager.defineTask(TAREA, async () => {
    try {
      const token = await session.read();
      if (!token || !(await activos()))
        return BackgroundTask.BackgroundTaskResult.Success;
      const r = await api.resumen(token);
      await enFila(async () => {
        // Pudo cerrar sesión o apagarlos mientras respondía el servidor.
        if ((await session.read()) === token && (await activos()))
          await aplicar(r, true);
      });
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

// La tarea y la pantalla comparten lo guardado: se atienden de una en una.
let fila: Promise<unknown> = Promise.resolve();
function enFila<T>(work: () => Promise<T>) {
  const turno = fila.then(work, work);
  fila = turno.catch(() => undefined);
  return turno;
}
const activos = async () => (await SecureStore.getItemAsync(ELECCION)) === "si";
const permitido = async () =>
  (await Notifications.getPermissionsAsync()).granted;
const canal = () =>
  Notifications.setNotificationChannelAsync(CANAL, {
    name: "Recordatorios de cuota",
    importance: Notifications.AndroidImportance.HIGH,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });

async function leerEnviados(): Promise<Enviados> {
  try {
    return JSON.parse((await SecureStore.getItemAsync(ENVIADOS)) ?? "{}");
  } catch {
    return {};
  }
}

async function aplicar(r: Resumen, mostrar: boolean) {
  if (!(await permitido())) return;
  const now = Date.now();
  await canal();
  const enEspera = (
    await Notifications.getAllScheduledNotificationsAsync()
  ).map((n) => String(n.content.data?.vence));
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const {
    request,
  } of await Notifications.getPresentedNotificationsAsync()) {
    const vence = request.content.data?.vence;
    if (typeof vence === "string" && !avisoVigente(r.loans, vence, now))
      await Notifications.dismissNotificationAsync(request.identifier);
  }
  const enviados = avisados(await leerEnviados(), enEspera, now);
  for (const a of avisos(r.loans, enviados, now)) {
    // Con la app abierta ya está viendo sus cuotas; ese aviso queda para la próxima revisión.
    if (a.at === null && !mostrar) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: a.id,
      content: { title: a.title, body: a.body, data: { vence: a.vence } },
      trigger:
        a.at === null
          ? { channelId: CANAL }
          : {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: a.at,
              channelId: CANAL,
            },
    });
    for (const key of a.keys) enviados[key] = a.at ?? now;
  }
  await SecureStore.setItemAsync(ENVIADOS, JSON.stringify(enviados));
}

async function registrar() {
  if (!(await TaskManager.isTaskRegisteredAsync(TAREA)))
    await BackgroundTask.registerTaskAsync(TAREA, { minimumInterval: 180 });
}
async function quitar() {
  if (await TaskManager.isTaskRegisteredAsync(TAREA))
    await BackgroundTask.unregisterTaskAsync(TAREA);
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
}

export const recordatorios = {
  async estado(): Promise<Recordatorios> {
    if (!disponible) return "no-disponible";
    const eleccion = await SecureStore.getItemAsync(ELECCION);
    if (!eleccion) return "preguntar";
    if (eleccion !== "si") return "apagados";
    return (await permitido()) ? "activos" : "bloqueados";
  },
  /** Guarda que los quiere, pide el permiso del teléfono y empieza a revisar. */
  activar: () =>
    enFila(async () => {
      await canal(); // Android 13 solo muestra la pregunta del permiso si ya hay un canal.
      if (!(await permitido())) await Notifications.requestPermissionsAsync();
      await SecureStore.setItemAsync(ELECCION, "si");
      await registrar();
    }),
  apagar: () =>
    enFila(async () => {
      await SecureStore.setItemAsync(ELECCION, "no");
      await quitar();
    }),
  /** Con datos recién cargados: retira lo que ya se pagó y deja puesto lo de mañana si es de noche. */
  async actualizar(r: Resumen) {
    if (!disponible) return;
    await enFila(async () => {
      if (!(await activos())) return;
      await registrar();
      await aplicar(r, false);
    });
  },
  /** Al cerrar sesión no queda nada de ese cliente en el teléfono. */
  async olvidar() {
    if (!disponible) return;
    await enFila(async () => {
      await SecureStore.deleteItemAsync(ELECCION);
      await SecureStore.deleteItemAsync(ENVIADOS);
      await quitar();
    });
  },
  /** Avisa cuando el cliente toca un recordatorio. */
  alTocar(accion: () => void) {
    if (!disponible) return () => undefined;
    const sub = Notifications.addNotificationResponseReceivedListener(accion);
    return () => sub.remove();
  },
};
