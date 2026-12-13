import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError, login, setServerUrl } from "../api";
import { normalizeServerUrl, saveServerUrl, type Session } from "../storage";
import { colors } from "../theme";
import { Button, Notice } from "../ui";

export function LoginScreen({ initialServer, onLoggedIn }: { initialServer: string; onLoggedIn: (session: Session) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [server, setServer] = useState(initialServer);
  const [showServer, setShowServer] = useState(!initialServer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!email.trim() || !password) { setError("Escribe tu correo y contraseña."); return; }
    setBusy(true); setError(null);
    try {
      const url = normalizeServerUrl(server);
      setServerUrl(url); await saveServerUrl(url);
      onLoggedIn(await login(email.trim(), password));
    } catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo iniciar sesión."); }
    finally { setBusy(false); }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.navy }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        <Text style={s.brand}>Kredimax</Text>
        <Text style={s.subtitle}>Aprobación de solicitudes</Text>
        <View style={s.card}>
          {error ? <Notice tone="bad" text={error} /> : null}
          <Text style={s.label}>Correo</Text>
          <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="correo@empresa.com" />
          <Text style={s.label}>Contraseña</Text>
          <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" placeholder="Tu contraseña" onSubmitEditing={submit} />
          {showServer ? (
            <>
              <Text style={s.label}>Servidor</Text>
              <TextInput style={s.input} value={server} onChangeText={setServer} autoCapitalize="none" keyboardType="url" placeholder="https://kredimax.tudominio.com" />
            </>
          ) : null}
          <View style={{ height: 8 }} />
          <Button label="Entrar" onPress={submit} busy={busy} />
          {!showServer ? <Button label="Cambiar servidor" kind="ghost" onPress={() => setShowServer(true)} /> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", padding: 24 },
  brand: { color: "#fff", fontSize: 36, fontWeight: "800", textAlign: "center" },
  subtitle: { color: "#BFD3F2", fontSize: 16, textAlign: "center", marginBottom: 28 },
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 20 },
  label: { color: colors.secondary, fontSize: 13, fontWeight: "700", marginTop: 10, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#C7C7CC", borderRadius: 12, paddingHorizontal: 14, minHeight: 48, fontSize: 16, color: colors.ink },
});
