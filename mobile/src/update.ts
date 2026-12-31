import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";

// Las versiones nuevas se reparten desde el servidor Kredimax (/api/apps/version y /descargas/adm).
// Mientras el repositorio siga público, si el servidor no responde se consulta GitHub Releases
// (etiqueta "apk-<número de compilación>"). Con el repositorio privado esa consulta da 404 y se ignora.
const UPDATE_SERVER = "https://app.kredimax.com.do";
const LATEST_RELEASE = "https://api.github.com/repos/MicaelCedano/kredimax/releases/latest";

export type AvailableUpdate = { build: number; url: string };

export function currentBuild(): number {
  return Number((Constants.expoConfig?.android as { versionCode?: number } | undefined)?.versionCode ?? 1) || 1;
}

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: controller.signal });
    return response.ok ? await response.json() : null;
  } finally { clearTimeout(timer); }
}

async function fromServer(): Promise<AvailableUpdate | null | undefined> {
  const versions = await getJson(`${UPDATE_SERVER}/api/apps/version`).catch(() => undefined) as { adm?: { build?: unknown; path?: unknown } } | null | undefined;
  if (!versions) return undefined; // Servidor sin respuesta: probar con GitHub.
  const build = Number(versions.adm?.build);
  if (!Number.isInteger(build) || build <= 0 || versions.adm?.path !== "/descargas/adm") return undefined;
  return build > currentBuild() ? { build, url: `${UPDATE_SERVER}/descargas/adm` } : null;
}

async function fromGithub(): Promise<AvailableUpdate | null> {
  const release = await getJson(LATEST_RELEASE, { Accept: "application/vnd.github+json" }).catch(() => null) as { tag_name?: string; assets?: { name: string; browser_download_url: string }[] } | null;
  const build = Number(/^apk-(\d+)$/.exec(release?.tag_name ?? "")?.[1]);
  const asset = release?.assets?.find((item) => item.name.endsWith(".apk"));
  if (!build || !asset || build <= currentBuild()) return null;
  return { build, url: asset.browser_download_url };
}

/** Devuelve la versión nueva si el servidor (o, de respaldo, GitHub) tiene una compilación mayor a la instalada. */
export async function checkForUpdate(): Promise<AvailableUpdate | null> {
  if (Platform.OS !== "android") return null;
  try {
    const server = await fromServer();
    return server === undefined ? await fromGithub() : server;
  } catch { return null; }
}

/** Descarga el APK y abre el instalador de Android (el usuario confirma la instalación). */
export async function downloadAndInstall(update: AvailableUpdate): Promise<void> {
  const target = new File(Paths.cache, `kredimax-${update.build}.apk`);
  if (target.exists) target.delete();
  // Se guarda con nombre .apk fijo: la descarga del servidor (/descargas/adm) no trae el nombre en la dirección.
  const file = await File.downloadFileAsync(update.url, target, { idempotent: true });
  const contentUri = await getContentUriAsync(file.uri);
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: "application/vnd.android.package-archive",
  });
}
