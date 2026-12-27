import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { changePassword, fetchProfile, saveProfileName } from "../api";
import { roleLabels } from "../format";
import { Building2, Eye, EyeOff, KeyRound, Save, UserRound } from "../icons";
import { Columns } from "../layout";
import { Page } from "../page";
import type { Session } from "../storage";
import { errorText, useRemote } from "../useRemote";
import { Button, Field, IconButton, Input, Notice, Panel, SectionTitle } from "../ui";

/** Datos propios, nombre y contraseña, como /perfil en la web. */
export function ProfileScreen({ onSession, onPasswordChanged }: { onSession: (session: Session) => void; onPasswordChanged: () => void }) {
  const { data, error, busy, reload } = useRemote(fetchProfile, "No se pudo cargar tu perfil.");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "positive" | "danger"; text: string } | null>(null);
  useEffect(() => { if (data) setName(data.name); }, [data]);
  async function save() {
    if (name.trim().length < 2) { setMessage({ tone: "danger", text: "Escribe un nombre entre 2 y 200 caracteres." }); return; }
    setSaving(true); setMessage(null);
    try { const session = await saveProfileName(name.trim()); if (session) onSession(session); setMessage({ tone: "positive", text: "Tu perfil se actualizó correctamente." }); }
    catch (e) { setMessage({ tone: "danger", text: errorText(e, "No se pudo guardar el nombre. Intenta de nuevo.") }); }
    finally { setSaving(false); }
  }
  return (
    <Page title="Mi perfil" description="Tus datos, los de tu empresa y tu contraseña de acceso." error={error} busy={busy} loaded={Boolean(data)} onReload={reload}>
      {data ? <Columns gap={20}>
        <><Panel style={{ gap: 16 }}>
          <SectionTitle icon={UserRound}>Información personal</SectionTitle>
          <Field label="Correo de acceso" value={data.email} />
          <Input label="Nombre completo" value={name} onChangeText={setName} maxLength={200} autoComplete="name" />
          {message ? <Notice tone={message.tone} text={message.text} /> : null}
          <Button icon={Save} label="Guardar perfil" busy={saving} onPress={save} />
        </Panel>
        <Panel style={{ gap: 14 }}>
          <SectionTitle icon={Building2}>Datos de la empresa</SectionTitle>
          <Field label="Empresa" value={data.legalName !== data.company ? `${data.company}\n${data.legalName}` : data.company} />
          <Field label="Rol en la empresa" value={roleLabels[data.role] ?? data.role} />
          <Field label="Sucursal asignada" value={data.branch} />
        </Panel></>
        <PasswordPanel onChanged={onPasswordChanged} />
      </Columns> : null}
    </Page>
  );
}

function PasswordPanel({ onChanged }: { onChanged: () => void }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eye = <IconButton icon={visible ? EyeOff : Eye} label={visible ? "Ocultar contraseñas" : "Mostrar contraseñas"} onPress={() => setVisible(!visible)} />;
  async function submit() {
    if (!current) { setError("Escribe tu contraseña actual."); return; }
    if (password.length < 12) { setError("La contraseña nueva debe tener al menos 12 caracteres."); return; }
    if (password !== confirmation) { setError("Las contraseñas nuevas no coinciden."); return; }
    setBusy(true); setError(null);
    try {
      await changePassword({ current, password, confirmation });
      Alert.alert("Contraseña cambiada", "Inicia sesión con la contraseña nueva.");
      onChanged();
    } catch (e) { setError(errorText(e, "No se pudo cambiar la contraseña. Intenta de nuevo.")); setBusy(false); }
  }
  const common = { secureTextEntry: !visible, autoCapitalize: "none" as const, autoCorrect: false, maxLength: 256 };
  return (
    <Panel style={{ gap: 16 }}>
      <SectionTitle icon={KeyRound}>Cambiar contraseña</SectionTitle>
      <Input label="Contraseña actual" value={current} onChangeText={setCurrent} autoComplete="current-password" right={eye} {...common} />
      <Input label="Contraseña nueva" value={password} onChangeText={setPassword} autoComplete="new-password" {...common} />
      <Input label="Confirmar contraseña nueva" value={confirmation} onChangeText={setConfirmation} autoComplete="new-password" {...common} />
      <Notice text="Usa al menos 12 caracteres. Después del cambio tendrás que iniciar sesión con la contraseña nueva." />
      {error ? <Notice tone="danger" text={error} /> : null}
      <View><Button icon={KeyRound} label="Cambiar contraseña" busy={busy} onPress={submit} /></View>
    </Panel>
  );
}
