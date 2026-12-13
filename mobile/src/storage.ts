import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";

const KEYS = { session: "kredimax.session", server: "kredimax.server" } as const;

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
export async function saveSession(session: Session) { await SecureStore.setItemAsync(KEYS.session, JSON.stringify(session)); }
export async function clearSession() { await SecureStore.deleteItemAsync(KEYS.session).catch(() => undefined); }

export async function loadServerUrl(): Promise<string> {
  const stored = await SecureStore.getItemAsync(KEYS.server).catch(() => null);
  return stored || defaultServerUrl;
}
export async function saveServerUrl(url: string) { await SecureStore.setItemAsync(KEYS.server, url); }
