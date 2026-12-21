import { useState } from "react";
import { View } from "react-native";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import { Button, Field, T, Card, logo, useTheme } from "./ui";
export function Auth({
  login,
  forced,
  busy,
  submit,
  cancel,
}: {
  login: boolean;
  forced: boolean;
  busy: boolean;
  submit: (id: string, current: string, next: string) => void;
  cancel: () => void;
}) {
  const t = useTheme();
  const [id, setId] = useState(""),
    [current, setCurrent] = useState(""),
    [next, setNext] = useState(""),
    [confirm, setConfirm] = useState(""),
    [error, fail] = useState("");
  function validate() {
    if (login && id.length !== 11)
      return fail("Escribe los 11 dígitos de tu cédula.");
    if (!current) return fail("Escribe tu clave actual.");
    if (!login && next.length < 8)
      return fail("La clave nueva debe tener al menos 8 caracteres.");
    if (!login && next !== confirm)
      return fail("Las claves nuevas no coinciden.");
    fail("");
    submit(id, current, next);
  }
  return (
    <View style={{ gap: 24 }}>
      {login ? (
        <View
          style={{
            backgroundColor: "#062653",
            alignSelf: "flex-start",
            padding: 14,
            borderRadius: 16,
          }}
        >
          {logo}
        </View>
      ) : (
        <LockKeyhole size={36} color={t.blue} />
      )}
      <View style={{ gap: 8 }}>
        <T size={30} bold>
          {login
            ? "Entra a tu cuenta"
            : forced
              ? "Crea tu nueva clave"
              : "Cambiar clave"}
        </T>
        <T color={t.sub} size={15}>
          {login
            ? "Consulta tus cuotas, pagos y recibos en un solo lugar."
            : forced
              ? "Para continuar, cambia tu clave inicial por una de al menos 8 caracteres."
              : "Elige una clave de al menos 8 caracteres."}
        </T>
      </View>
      <Card style={{ gap: 18 }}>
        {login && <Field label="Cédula" value={id} set={setId} id />}
        <Field
          label={login ? "Clave" : forced ? "Clave inicial" : "Clave actual"}
          value={current}
          set={setCurrent}
        />
        {!login && (
          <>
            <Field label="Nueva clave" value={next} set={setNext} />
            <Field
              label="Confirma tu nueva clave"
              value={confirm}
              set={setConfirm}
            />
          </>
        )}
        {!!error && <T color={t.red}>{error}</T>}
        <Button
          label={login ? "Entrar" : "Guardar clave"}
          icon={login ? ArrowRight : LockKeyhole}
          busy={busy}
          onPress={validate}
        />
        {!login && (
          <Button
            label={forced ? "Cerrar sesión" : "Cancelar"}
            disabled={busy}
            tone="plain"
            onPress={cancel}
          />
        )}
      </Card>
      {login && (
        <View style={{ paddingHorizontal: 6, gap: 5 }}>
          <T bold color={t.blue}>
            ¿Es tu primera vez?
          </T>
          <T color={t.sub}>
            Tu clave inicial son los últimos 4 dígitos de tu cédula. Al entrar
            podrás cambiarla.
          </T>
        </View>
      )}
    </View>
  );
}
