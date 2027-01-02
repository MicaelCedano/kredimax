import { Directory, File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { withFreshSession, type FileSource } from "./api";

// Copia temporal: Android necesita un archivo para abrirlo con el visor del teléfono. Solo se guarda el último.
const folder = () => new Directory(Paths.cache, "documentos");

export function clearOpenedDocuments() {
  try { const dir = folder(); if (dir.exists) dir.delete(); } catch { /* se borra la próxima vez */ }
}

/** Carpeta temporal vacía: solo se guarda el último archivo abierto o compartido. */
export function freshFolder() {
  clearOpenedDocuments();
  const dir = folder();
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** «Cédula de identidad» → «Cedula-de-identidad»: el visor del teléfono muestra el nombre del archivo. */
export const fileName = (label: string) => label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "documento";

/** Descarga un documento privado con la sesión actual y lo abre con el visor del teléfono (Android) o el menú de compartir (iPhone). */
export async function openDocument(source: () => FileSource, label: string): Promise<void> {
  const dir = freshFolder();
  const file = await withFreshSession(source, ({ uri, headers }) => File.downloadFileAsync(uri, dir, { headers, idempotent: true }));
  const bytes = (await file.bytes()).subarray(0, 4);
  const pdf = bytes[0] === 0x25 && bytes[1] === 0x50;
  const named = new File(dir, `${fileName(label)}${pdf ? ".pdf" : file.extension}`);
  if (named.uri !== file.uri) file.copySync(named, { overwrite: true });
  if (Platform.OS === "ios") { await Sharing.shareAsync(named.uri, { dialogTitle: label }); return; }
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: await getContentUriAsync(named.uri),
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: pdf ? "application/pdf" : "image/*",
  });
}
