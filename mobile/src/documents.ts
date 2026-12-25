import { Directory, File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { withFreshSession, type FileSource } from "./api";

// Copia temporal: Android necesita un archivo para abrirlo con el visor del teléfono. Solo se guarda el último.
const folder = () => new Directory(Paths.cache, "documentos");

export function clearOpenedDocuments() {
  try { const dir = folder(); if (dir.exists) dir.delete(); } catch { /* se borra la próxima vez */ }
}

/** Descarga un documento privado con la sesión actual y lo abre con el visor de PDF o imágenes del teléfono. */
export async function openDocument(source: () => FileSource): Promise<void> {
  clearOpenedDocuments();
  const dir = folder();
  dir.create({ intermediates: true, idempotent: true });
  const file = await withFreshSession(source, ({ uri, headers }) => File.downloadFileAsync(uri, dir, { headers, idempotent: true }));
  const bytes = (await file.bytes()).subarray(0, 4);
  const type = bytes[0] === 0x25 && bytes[1] === 0x50 ? "application/pdf" : "image/*";
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: await getContentUriAsync(file.uri),
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type,
  });
}
