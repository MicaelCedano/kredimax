import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { registerPushToken } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type PushStatus = { state: "active" | "denied" | "unavailable"; token: string | null };

/** Pide permiso, obtiene el token de Firebase y lo registra en el servidor. Nunca lanza. */
export async function enablePush(): Promise<PushStatus> {
  if (Platform.OS !== "android") return { state: "unavailable", token: null };
  try {
    await Notifications.setNotificationChannelAsync("solicitudes", {
      name: "Solicitudes nuevas", importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 250, 150, 250], lightColor: "#006BE0",
    });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return { state: "denied", token: null };
    const device = await Notifications.getDevicePushTokenAsync();
    const token = String(device.data);
    await registerPushToken(token);
    return { state: "active", token };
  } catch {
    // Sin google-services.json o sin Google Play Services no hay token; la app sigue funcionando sin avisos.
    return { state: "unavailable", token: null };
  }
}

export function applicationIdFrom(response: Notifications.NotificationResponse | null | undefined): string | null {
  const id = response?.notification.request.content.data?.applicationId;
  return typeof id === "string" ? id : null;
}
