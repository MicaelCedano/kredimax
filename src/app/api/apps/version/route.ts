import { publicVersions } from "@/lib/app-downloads/apk-catalog";
import { apkDirectory, readApkManifest } from "@/lib/app-downloads/apk-store.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Última compilación de cada app Android. Kredimax ADM la consulta para avisar de versiones nuevas. */
export async function GET() {
  const dir = apkDirectory();
  const versions = dir ? publicVersions(await readApkManifest(dir)) : {};
  return Response.json(versions, { headers: { "Cache-Control": "no-store" } });
}
