import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { bootstrap, fetchApplications, type ApplicationSummary } from "./api";
import { money } from "./format";
import { READABLE_LOCKED } from "./storage";

// Sin Firebase: Android despierta la app cada ~15 min (WorkManager) para revisar solicitudes nuevas
// y mostrar una notificación local. Android puede espaciar más las revisiones si ahorra batería.
// En iPhone el sistema decide cuándo despertarla: puede tardar horas y no lo hace si el usuario cerró la app.
export const CHECK_TASK = "kredimax-check-applications";
const SEEN_KEY = "kredimax.lastSeen";
export const CHANNEL_ID = "solicitudes";

export async function ensureChannel() {
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Solicitudes nuevas", importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 250, 150, 250], lightColor: "#006BE0",
  });
}

/** Marca como vistas las solicitudes actuales (al abrir la lista) para no avisar de lo que el usuario ya vio. */
export async function markSeen(items: ApplicationSummary[]) {
  const newest = items.reduce((max, item) => Math.max(max, Date.parse(item.createdAt) || 0), 0);
  const current = Number(await SecureStore.getItemAsync(SEEN_KEY).catch(() => null)) || 0;
  if (newest > current) await SecureStore.setItemAsync(SEEN_KEY, String(newest), READABLE_LOCKED);
  else if (!current) await SecureStore.setItemAsync(SEEN_KEY, String(Date.now()), READABLE_LOCKED);
}
export async function resetSeen() { await SecureStore.deleteItemAsync(SEEN_KEY).catch(() => undefined); }

TaskManager.defineTask(CHECK_TASK, async () => {
  try {
    const { session } = await bootstrap();
    if (!session) return BackgroundTask.BackgroundTaskResult.Success;
    const items = await fetchApplications();
    const lastSeen = Number(await SecureStore.getItemAsync(SEEN_KEY)) || 0;
    if (!lastSeen) { await markSeen(items); return BackgroundTask.BackgroundTaskResult.Success; }
    const fresh = items.filter((item) => Date.parse(item.createdAt) > lastSeen);
    if (fresh.length) {
      await ensureChannel();
      const first = fresh[0];
      await Notifications.scheduleNotificationAsync({
        content: fresh.length === 1
          ? { title: "Nueva solicitud de financiamiento", body: [first.customerName, first.device, money(first.salePrice)].join(" · "), data: { applicationId: first.id } }
          : { title: `${fresh.length} solicitudes nuevas`, body: "Abre Kredimax ADM para revisarlas." },
        trigger: { channelId: CHANNEL_ID },
      });
      await markSeen(fresh);
    }
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function startBackgroundChecks() {
  try {
    if (!(await TaskManager.isTaskRegisteredAsync(CHECK_TASK))) await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: 15 });
  } catch { /* sin revisión en segundo plano; la lista se actualiza al abrir la app */ }
}
export async function stopBackgroundChecks() {
  try { if (await TaskManager.isTaskRegisteredAsync(CHECK_TASK)) await BackgroundTask.unregisterTaskAsync(CHECK_TASK); } catch { /* nada */ }
}
