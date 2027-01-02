import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";

const KEYS = { session: "kredimax.session", server: "kredimax.server", widget: "kredimax.widget" } as const;

/**
 * iPhone: la revisión en segundo plano corre con el teléfono bloqueado. Sin esto no podría leer la sesión ni guardar
 * la llave renovada, y el usuario tendría que volver a entrar. Android lo ignora.
 */
export const READABLE_LOCKED: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export type Session = { accessToken: string; refreshToken: string; tenantId: string; name: string; role: string };

export const defaultServerUrl: string = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? "";

export function normalizeServerUrl(value: string): string {
  let url = value.trim().replace(/\/+$/, "");
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url;
}

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEYS.session);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch { return null; }
}
export async function saveSession(session: Session) { await SecureStore.setItemAsync(KEYS.session, JSON.stringify(session), READABLE_LOCKED); }
export async function clearSession() {
  await SecureStore.deleteItemAsync(KEYS.session).catch(() => undefined);
  await SecureStore.deleteItemAsync(KEYS.widget).catch(() => undefined);
}

/** Últimas ganancias vistas en el widget, para no dejarlo vacío cuando no hay internet. Se borran al cerrar sesión. */
export async function loadWidgetData<T>(): Promise<T | null> {
  try { const raw = await SecureStore.getItemAsync(KEYS.widget); return raw ? (JSON.parse(raw) as T) : null; }
  catch { return null; }
}
export async function saveWidgetData(data: unknown) { await SecureStore.setItemAsync(KEYS.widget, JSON.stringify(data)).catch(() => undefined); }

// Dirección que guardaban las versiones anteriores al entrar; ahora el servidor es app.kredimax.com.do.
const OLD_SERVERS = new Set(["https://kredimax.com.do", "https://www.kredimax.com.do"]);

export async function loadServerUrl(): Promise<string> {
  const stored = await SecureStore.getItemAsync(KEYS.server).catch(() => null);
  if (!stored || OLD_SERVERS.has(normalizeServerUrl(stored).toLowerCase())) return defaultServerUrl;
  return stored;
}
export async function saveServerUrl(url: string) { await SecureStore.setItemAsync(KEYS.server, url, READABLE_LOCKED); }
