import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { ensureChannel, startBackgroundChecks } from "./background";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type PushStatus = { state: "active" | "denied" | "unavailable"; token: string | null };

/** Pide permiso de notificaciones y activa la revisión en segundo plano. No usa Firebase. Nunca lanza. */
export async function enablePush(): Promise<PushStatus> {
  if (Platform.OS !== "android") return { state: "unavailable", token: null };
  try {
    await ensureChannel();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return { state: "denied", token: null };
    await startBackgroundChecks();
    return { state: "active", token: null };
  } catch {
    return { state: "unavailable", token: null };
  }
}

export function applicationIdFrom(response: Notifications.NotificationResponse | null | undefined): string | null {
  const id = response?.notification.request.content.data?.applicationId;
  return typeof id === "string" ? id : null;
}
