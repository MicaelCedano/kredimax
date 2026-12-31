import { isApkApp } from "@/lib/app-downloads/apk-catalog";
import { apkDirectory, apkDownload } from "@/lib/app-downloads/apk-store.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Descarga pública del APK vigente: /descargas/adm y /descargas/cliente (para el QR y los enlaces). */
export async function GET(_request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { app } = await params;
  const dir = apkDirectory();
  if (!isApkApp(app) || !dir) return new Response("No hay descarga disponible.", { status: 404 });
  return (await apkDownload(dir, app)) ?? new Response("No hay descarga disponible.", { status: 404 });
}
