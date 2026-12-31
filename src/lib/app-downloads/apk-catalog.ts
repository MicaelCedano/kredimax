// Catálogo de las apps Android que el servidor reparte (sin depender de GitHub Releases).
// Lógica pura, sin acceso a disco, para poder probarla sola.

export const APK_APPS = {
  adm: { label: "Kredimax ADM", fileName: "kredimax-adm.apk" },
  cliente: { label: "KrediMax Cliente", fileName: "kredimax-cliente.apk" },
} as const;

export type ApkApp = keyof typeof APK_APPS;

export type ApkEntry = { build: number; file: string; size: number; sha256: string; publishedAt: string };
export type ApkManifest = Partial<Record<ApkApp, ApkEntry>>;

/** Mayor tamaño aceptado para un APK (los actuales pesan ~75 MB; Cloudflare corta en 100 MB). */
export const MAX_APK_BYTES = 95 * 1024 * 1024;

export function isApkApp(value: unknown): value is ApkApp {
  return typeof value === "string" && Object.hasOwn(APK_APPS, value);
}

/** Número de compilación: entero positivo, sin signos ni decimales. */
export function parseBuild(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value)) return null;
  const build = Number(value);
  return build > 0 ? build : null;
}

/** Nombre del archivo guardado para una compilación (siempre generado aquí, nunca tomado de la petición). */
export function storedFileName(app: ApkApp, build: number): string {
  return `${app}-${build}.apk`;
}

/** Lee el manifiesto guardado y descarta lo que no tenga la forma esperada. */
export function parseManifest(raw: unknown): ApkManifest {
  const manifest: ApkManifest = {};
  if (!raw || typeof raw !== "object") return manifest;
  for (const app of Object.keys(APK_APPS) as ApkApp[]) {
    const entry = (raw as Record<string, unknown>)[app] as Record<string, unknown> | undefined;
    if (!entry || typeof entry !== "object") continue;
    const build = typeof entry.build === "number" && Number.isInteger(entry.build) && entry.build > 0 ? entry.build : null;
    if (!build || entry.file !== storedFileName(app, build)) continue;
    manifest[app] = {
      build,
      file: entry.file,
      size: typeof entry.size === "number" ? entry.size : 0,
      sha256: typeof entry.sha256 === "string" ? entry.sha256 : "",
      publishedAt: typeof entry.publishedAt === "string" ? entry.publishedAt : "",
    };
  }
  return manifest;
}

/** Lo que ve cualquiera en /api/apps/version: versión y ruta de descarga, sin nombres de archivo internos. */
export function publicVersions(manifest: ApkManifest) {
  return Object.fromEntries((Object.keys(APK_APPS) as ApkApp[]).flatMap((app) => {
    const entry = manifest[app];
    return entry ? [[app, { build: entry.build, path: `/descargas/${app}`, size: entry.size, sha256: entry.sha256, publishedAt: entry.publishedAt }]] : [];
  }));
}

/** Compara el token de subida sin revelar por tiempos cuánto coincide. */
export function tokensMatch(expected: string, received: string): boolean {
  if (!expected || expected.length < 32) return false;
  const a = new TextEncoder().encode(expected);
  const b = new TextEncoder().encode(received);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ (b[i] ?? 0);
  return diff === 0;
}
