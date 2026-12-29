"use client";

import Link from "next/link";
import { useActionState } from "react";
import { KeyRound, Save } from "lucide-react";
import { SubmitButton } from "@/components/forms/submit-button";
import { usePreservedFormValues } from "@/components/forms/preserved-action-form";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Feedback } from "@/components/ui/feedback";
import { SECURITY_KEY_CANCELLED_MESSAGE } from "@/modules/security-keys/catalog";
import { withSecurityKey } from "@/modules/security-keys/client";
import { cancelCashExtension, grantCashExtension, saveCashHours, type CashHoursState } from "./hours-actions";
import { EXTENSION_MINUTES, formatInstantHour, type CashDay } from "./hours";
import { CashHoursFields } from "./hours-fields";

const securedHours = withSecurityKey<CashHoursState>(saveCashHours);
const securedExtension = withSecurityKey<CashHoursState>(grantCashExtension);

const messages: Record<string, string> = {
  "security-key-cancelled": SECURITY_KEY_CANCELLED_MESSAGE,
  "invalid-hours": "Marca al menos un día y revisa que la hora de cierre sea después de la de apertura.",
  invalid: "Elige el empleado y el tiempo de la prórroga.",
  forbidden: "Solo un administrador puede cambiar esto.",
  "member-not-found": "Ese empleado ya no está activo. Recarga la página.",
  "not-limited": "Ese empleado no tiene horario, así que no necesita prórroga.",
  "extension-not-active": "Esa prórroga ya había terminado.",
};
const Problem = ({ state }: { state: string }) => <Feedback tone="error">{messages[state] ?? "No se pudo guardar. Inténtalo de nuevo."}</Feedback>;

export function CashHoursDialog({ userId, name, hours }: { userId: string; name: string; hours: CashDay[] }) {
  const [state, action, pending] = useActionState(securedHours, null);
  return <ActionDialog trigger={hours.length ? "Cambiar horario" : "Poner horario"} title="Horario de caja" description={name}>
    <form action={action} className="space-y-4">
      <input type="hidden" name="userId" value={userId}/>
      <CashHoursFields hours={hours.length ? hours : undefined} disabled={pending}/>
      {state && (state.state === "saved" ? <Feedback tone="success">Horario guardado. Ya está en efecto.</Feedback> : <Problem state={state.state}/>)}
      <SubmitButton disabled={pending} className="km-primary w-full"><Save size={16} aria-hidden/>{pending ? "Guardando…" : "Guardar horario"}</SubmitButton>
    </form>
  </ActionDialog>;
}

export function ExtensionForm({ people, hasKey }: { people: { userId: string; name: string }[]; hasKey: boolean }) {
  const [state, action, pending] = useActionState(securedExtension, null);
  const { formRef, preserve } = usePreservedFormValues(state?.state === "granted" ? null : state, ["userId", "minutes", "reason"]);
  if (!people.length) return <p className="text-sm leading-6 text-muted">Ningún empleado tiene horario todavía. Ponle uno abajo y aquí podrás darle prórrogas.</p>;
  return <form ref={formRef} action={action} onSubmit={preserve} className="space-y-4">
    {!hasKey && <Feedback tone="warning">Todavía no tienes una llave registrada, y sin ella no se puede dar una prórroga. <Link href="/perfil/llaves" className="font-semibold underline">Registrar mi llave</Link></Feedback>}
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-xs font-semibold text-secondary">Empleado<select name="userId" required defaultValue={people.length === 1 ? people[0].userId : ""} className="km-input mt-1.5 w-full"><option value="" disabled>Elige un empleado</option>{people.map((person) => <option key={person.userId} value={person.userId}>{person.name}</option>)}</select></label>
      <label className="block text-xs font-semibold text-secondary">Tiempo extra<select name="minutes" defaultValue="60" className="km-input mt-1.5 w-full">{EXTENSION_MINUTES.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutos` : minutes === 60 ? "1 hora" : `${minutes / 60} horas`}</option>)}</select></label>
    </div>
    <label className="block text-xs font-semibold text-secondary">Motivo <span className="font-normal text-muted">· opcional</span><input name="reason" maxLength={200} placeholder="Ej. Dos clientes vienen a pagar tarde" className="km-input mt-1.5 w-full"/></label>
    <p className="text-xs leading-5 text-muted">Si la caja está abierta, el tiempo se suma a la hora de cierre. Si está cerrada, cuenta desde ahora. Lo que cobre entra en el mismo cuadre del día, aunque ya lo haya hecho.</p>
    {state && (state.state === "granted" && state.until ? <Feedback tone="success">Prórroga dada. La caja queda abierta hasta las {formatInstantHour(state.until)}</Feedback> : <Problem state={state.state}/>)}
    <SubmitButton disabled={pending || !hasKey} className="km-primary disabled:opacity-60"><KeyRound size={16} aria-hidden/>{pending ? "Confirmando…" : "Dar prórroga con mi llave"}</SubmitButton>
  </form>;
}

export function CancelExtension({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(cancelCashExtension, null);
  return <form action={action} className="flex flex-wrap items-center gap-2">
    <input type="hidden" name="extensionId" value={id}/>
    <button type="submit" disabled={pending} aria-label={`Terminar ahora la prórroga de ${name}`} className="min-h-10 rounded-lg border border-danger-line px-3 text-xs font-semibold text-danger hover:bg-danger-soft disabled:opacity-60">{pending ? "Terminando…" : "Terminar ahora"}</button>
    {state && state.state !== "cancelled" && <Problem state={state.state}/>}
  </form>;
}
