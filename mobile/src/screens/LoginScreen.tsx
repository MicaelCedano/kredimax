import { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, login, setServerUrl } from "../api";
import { ArrowRight, Eye, EyeOff } from "../icons";
import { AppearanceButton, openWeb } from "../Shell";
import { normalizeServerUrl, saveServerUrl, type Session } from "../storage";
import { themed, useTheme } from "../theme";
import { BrandLogo, Button, Input, Notice, Panel } from "../ui";

export function LoginScreen({ initialServer, onLoggedIn }: { initialServer: string; onLoggedIn: (session: Session) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [server, setServer] = useState(initialServer);
  const [showServer, setShowServer] = useState(!initialServer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!email.trim() || !password) { setError("Escribe un usuario o correo y una contraseña válidos."); return; }
    setBusy(true); setError(null);
    try {
      const url = normalizeServerUrl(server);
      setServerUrl(url); await saveServerUrl(url);
      onLoggedIn(await login(email.trim(), password));
    } catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo iniciar sesión."); }
    finally { setBusy(false); }
  }
  const web = (path: string) => { setServerUrl(normalizeServerUrl(server)); openWeb(path); };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.canvas }} behavior="padding">
      <ScrollView contentContainerStyle={[s.container, { paddingTop: insets.top + 76, paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <Panel style={s.card}>
          <View style={{ alignItems: "center" }}><BrandLogo width={220} /></View>
          <Text accessibilityRole="header" style={s.title}>Bienvenido a KrediMax</Text>
          <Text style={s.subtitle}>Ingresa a tu espacio de trabajo.</Text>
          <View style={{ gap: 16, marginTop: 24 }}>
            <Input label="Usuario o correo electrónico" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} autoComplete="username" keyboardType="email-address" maxLength={254} />
            <Input label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry={!visible} autoCapitalize="none" autoComplete="password" maxLength={256} onSubmitEditing={submit}
              right={<Pressable accessibilityRole="button" accessibilityLabel={visible ? "Ocultar contraseña" : "Mostrar contraseña"} onPress={() => setVisible(!visible)} style={s.eye}>{visible ? <EyeOff size={18} color={c.muted} /> : <Eye size={18} color={c.muted} />}</Pressable>} />
            {showServer ? <Input label="Servidor" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://app.kredimax.com.do" /> : null}
            {error ? <Notice text={error} /> : null}
            <Button label="Entrar" iconRight={ArrowRight} onPress={submit} busy={busy} />
          </View>
          <View style={{ marginTop: 14 }}><Button kind="link" label="¿Olvidaste tu contraseña?" onPress={() => web("/login?recover=1")} /></View>
        </Panel>
        <Text style={s.foot}>Plataforma de financiamiento · República Dominicana</Text>
        <View style={s.links}>
          <Pressable accessibilityRole="link" onPress={() => web("/privacidad")} hitSlop={10}><Text style={s.link}>Privacidad</Text></Pressable>
          {!showServer ? <Pressable accessibilityRole="button" onPress={() => setShowServer(true)} hitSlop={10}><Text style={s.link}>Cambiar servidor</Text></Pressable> : null}
        </View>
      </ScrollView>
      <View style={{ position: "absolute", right: 16 + insets.right, top: 16 + insets.top }}><AppearanceButton /></View>
    </KeyboardAvoidingView>
  );
}

const useStyles = themed((c) => ({
  container: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 16 },
  card: { width: "100%", maxWidth: 480, padding: 24 },
  title: { marginTop: 32, fontSize: 26, lineHeight: 34, fontWeight: "700", letterSpacing: -0.6, textAlign: "center", color: c.ink },
  subtitle: { marginTop: 8, fontSize: 14, lineHeight: 22, textAlign: "center", color: c.muted },
  eye: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  foot: { marginTop: 32, fontSize: 13, color: c.muted, textAlign: "center" },
  links: { flexDirection: "row", gap: 24, marginTop: 14 },
  link: { fontSize: 13, color: c.accent },
}));
