import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { APK_APPS, MAX_APK_BYTES, parseManifest, storedFileName, type ApkApp, type ApkEntry, type ApkManifest } from "./apk-catalog";

const MANIFEST = "versiones.json";

/** Carpeta del servidor donde viven los APK. Sin ella (por ejemplo en Vercel) no se reparte nada. */
export function apkDirectory(): string | null {
  const dir = process.env.KREDIMAX_APK_DIR?.trim();
  return dir && path.isAbsolute(dir) ? dir : null;
}

export async function readApkManifest(dir: string): Promise<ApkManifest> {
  try { return parseManifest(JSON.parse(await readFile(path.join(dir, MANIFEST), "utf8"))); }
  catch { return {}; }
}

async function writeManifest(dir: string, manifest: ApkManifest) {
  const temp = path.join(dir, `.${MANIFEST}.${randomUUID()}`);
  await writeFile(temp, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o644 });
  await rename(temp, path.join(dir, MANIFEST));
}

/** Respuesta con el APK vigente de una app, o null si no hay ninguno publicado. */
export async function apkDownload(dir: string, app: ApkApp): Promise<Response | null> {
  const entry = (await readApkManifest(dir))[app];
  if (!entry) return null;
  const file = path.join(dir, entry.file);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return null;
  const body = Readable.toWeb(createReadStream(file)) as unknown as ReadableStream<Uint8Array>;
  return new Response(body, {
    headers: {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Length": String(info.size),
      "Content-Disposition": `attachment; filename="${APK_APPS[app].fileName}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Kredimax-Build": String(entry.build),
    },
  });
}

export class ApkPublishError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/**
 * Guarda un APK nuevo y lo deja como vigente. Escribe primero en un archivo temporal, revisa tamaño
 * y que sea un APK (zip), y solo entonces cambia el manifiesto. Conserva la versión anterior para volver atrás a mano.
 */
export async function publishApk(dir: string, app: ApkApp, build: number, source: AsyncIterable<Uint8Array>): Promise<ApkEntry> {
  await mkdir(dir, { recursive: true, mode: 0o755 });
  const current = await readApkManifest(dir);
  const previous = current[app];
  if (previous && build <= previous.build) throw new ApkPublishError(`Ya hay publicada la compilación ${previous.build}; sube una mayor.`, 409);

  const temp = path.join(dir, `.subida-${randomUUID()}`);
  const hash = createHash("sha256");
  let size = 0;
  let head = Buffer.alloc(0);
  const handle = await open(temp, "wx", 0o644);
  try {
    for await (const chunk of source) {
      size += chunk.byteLength;
      if (size > MAX_APK_BYTES) throw new ApkPublishError("El archivo es demasiado grande.", 413);
      if (head.length < 4) head = Buffer.concat([head, Buffer.from(chunk.subarray(0, 4))]).subarray(0, 4);
      hash.update(chunk);
      await handle.write(chunk);
    }
    await handle.close();
    if (size === 0 || !head.equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) throw new ApkPublishError("El archivo no es un APK.", 400);
    const file = storedFileName(app, build);
    await rename(temp, path.join(dir, file));
    const entry: ApkEntry = { build, file, size, sha256: hash.digest("hex"), publishedAt: new Date().toISOString() };
    await writeManifest(dir, { ...(await readApkManifest(dir)), [app]: entry });
    return entry;
  } catch (error) {
    await handle.close().catch(() => undefined);
    await rm(temp, { force: true });
    throw error;
  }
}
