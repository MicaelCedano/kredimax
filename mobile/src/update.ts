import Constants from "expo-constants";
import { Directory, File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";

// El APK se publica en Releases del repositorio público; la etiqueta es "apk-<número de compilación>".
const LATEST_RELEASE = "https://api.github.com/repos/MicaelCedano/kredimax/releases/latest";

export type AvailableUpdate = { build: number; url: string };

export function currentBuild(): number {
  return Number((Constants.expoConfig?.android as { versionCode?: number } | undefined)?.versionCode ?? 1) || 1;
}

/** Devuelve la versión nueva si el último release tiene un número de compilación mayor al instalado. */
export async function checkForUpdate(): Promise<AvailableUpdate | null> {
  if (Platform.OS !== "android") return null;
  if ((Constants.expoConfig?.extra as { checkUpdates?: boolean } | undefined)?.checkUpdates === false) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(LATEST_RELEASE, { headers: { Accept: "application/vnd.github+json" }, signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!response.ok) return null;
    const release = await response.json() as { tag_name?: string; assets?: { name: string; browser_download_url: string }[] };
    const build = Number(/^apk-(\d+)$/.exec(release.tag_name ?? "")?.[1]);
    const asset = release.assets?.find((item) => item.name.endsWith(".apk"));
    if (!build || !asset || build <= currentBuild()) return null;
    return { build, url: asset.browser_download_url };
  } catch { return null; }
}

/** Descarga el APK y abre el instalador de Android (el usuario confirma la instalación). */
export async function downloadAndInstall(update: AvailableUpdate): Promise<void> {
  const target = new File(Paths.cache, `kredimax-${update.build}.apk`);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(update.url, new Directory(Paths.cache), { idempotent: true });
  const contentUri = await getContentUriAsync(file.uri);
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: "application/vnd.android.package-archive",
  });
}
