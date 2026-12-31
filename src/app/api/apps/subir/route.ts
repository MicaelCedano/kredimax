import { isApkApp, parseBuild, tokensMatch } from "@/lib/app-downloads/apk-catalog";
import { ApkPublishError, apkDirectory, publishApk } from "@/lib/app-downloads/apk-store.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Sube un APK nuevo al servidor (lo usa GitHub Actions al compilar). Cuerpo: el APK tal cual.
 * Requiere `Authorization: Bearer <KREDIMAX_APK_UPLOAD_TOKEN>`. Esta ruta queda fuera de `proxy.ts`
 * para que Next.js no copie el archivo en memoria ni lo corte a 10 MB.
 */
export async function POST(request: Request) {
  const expected = process.env.KREDIMAX_APK_UPLOAD_TOKEN ?? "";
  const dir = apkDirectory();
  if (!dir || expected.length < 32) return json({ error: "La subida de APK no está activada en este servidor." }, 404);
  const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!tokensMatch(expected, received)) return json({ error: "No autorizado." }, 401);

  const params = new URL(request.url).searchParams;
  const app = params.get("app");
  const build = parseBuild(params.get("build"));
  if (!isApkApp(app) || !build) return json({ error: "Indica app (adm o cliente) y build." }, 400);
  if (!request.body) return json({ error: "Falta el archivo." }, 400);

  try {
    const entry = await publishApk(dir, app, build, request.body as unknown as AsyncIterable<Uint8Array>);
    return json({ app, build: entry.build, size: entry.size, sha256: entry.sha256 });
  } catch (error) {
    if (error instanceof ApkPublishError) return json({ error: error.message }, error.status);
    return json({ error: "No se pudo guardar el APK." }, 500);
  }
}
