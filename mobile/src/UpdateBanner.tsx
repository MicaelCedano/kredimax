import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { checkForUpdate, downloadAndInstall, type AvailableUpdate } from "./update";
import { themed, useTheme } from "./theme";
import { Notice } from "./ui";

/** Aviso de versión nueva: se ve en todas las pestañas; al tocarlo descarga el APK y abre el instalador de Android. */
export function UpdateBanner() {
  const s = useStyles();
  const { c } = useTheme();
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { checkForUpdate().then(setUpdate); }, []);
  if (!update) return null;

  async function install() {
    if (!update) return;
    setUpdating(true); setError(null);
    try { await downloadAndInstall(update); }
    catch { setError("No se pudo descargar la actualización. Revisa tu internet e inténtalo otra vez."); }
    finally { setUpdating(false); }
  }

  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.canvas }}>
      <Pressable onPress={install} disabled={updating} style={s.update}>
        <Text style={s.title}>{updating ? "Descargando actualización…" : "Hay una versión nueva de la app"}</Text>
        <Text style={s.text}>{updating ? "Cuando termine, Android te pedirá confirmar la instalación." : "Toca aquí para descargarla e instalarla."}</Text>
      </Pressable>
      {error ? <Notice tone="danger" text={error} /> : null}
    </View>
  );
}

const useStyles = themed((c) => ({
  update: { backgroundColor: c.action, borderRadius: 14, padding: 14 },
  title: { color: "#fff", fontSize: 15, fontWeight: "800" },
  text: { color: "#E6F0FF", fontSize: 13, marginTop: 2 },
}));
