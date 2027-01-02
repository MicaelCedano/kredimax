import * as SecureStore from "expo-secure-store";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Linking, Platform } from "react-native";
import { ErrorPortal } from "./api";
const key = "kredimax.v2.session";
/**
 * iPhone: la revisión en segundo plano corre con el teléfono bloqueado y sin esto no podría leer la sesión.
 * Android lo ignora.
 */
export const LEGIBLE_BLOQUEADO: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
// La vista previa web solo mantiene la sesión en memoria.
export const session = {
  read: () =>
    Platform.OS === "web"
      ? Promise.resolve(null)
      : SecureStore.getItemAsync(key),
  save: (token: string) =>
    Platform.OS === "web"
      ? Promise.resolve()
      : SecureStore.setItemAsync(key, token, LEGIBLE_BLOQUEADO),
  clear: () =>
    Platform.OS === "web"
      ? Promise.resolve()
      : SecureStore.deleteItemAsync(key),
};
export async function recibo(url: string, share: boolean) {
  try {
    if (!share) return await Linking.openURL(url);
    if (!(await Sharing.isAvailableAsync()))
      throw new ErrorPortal(
        "No hay aplicaciones para compartir. Descarga el PDF.",
      );
    const file = new File(Paths.cache, "recibo-" + Date.now() + ".pdf");
    try {
      await File.downloadFileAsync(url, file);
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/pdf",
        dialogTitle: "Compartir recibo",
      });
    } finally {
      if (file.exists) file.delete();
    }
  } catch (err) {
    if (err instanceof ErrorPortal) throw err;
    throw new ErrorPortal(
      "No se pudo abrir el recibo. Revisa tu conexión y vuelve a solicitarlo.",
    );
  }
}
