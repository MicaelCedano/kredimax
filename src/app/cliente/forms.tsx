"use client";

import { useActionState } from "react";
import { ArrowRight } from "lucide-react";
import { SubmitButton } from "@/components/forms/submit-button";
import { portalSetPassword, portalSignIn } from "./actions";

const input = "km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-3 text-base";

export function PortalLoginForm() {
  const [state, action] = useActionState(portalSignIn, null);
  return <form action={action} className="mt-6 space-y-4">
    <label className="block text-sm font-medium text-secondary">Cédula
      <input required name="cedula" inputMode="numeric" autoComplete="username" maxLength={13} placeholder="000-0000000-0" className={input}/></label>
    <label className="block text-sm font-medium text-secondary">Clave
      <input required type="password" name="password" autoComplete="current-password" maxLength={128} className={input}/></label>
    <p className="text-xs leading-5 text-muted">Si es tu primera vez, tu clave son los últimos 4 dígitos de tu cédula.</p>
    {state?.error && <p role="alert" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{state.error}</p>}
    <SubmitButton className="km-primary w-full">Entrar<ArrowRight size={16} aria-hidden/></SubmitButton>
  </form>;
}

export function PortalPasswordForm({ first }: { first: boolean }) {
  const [state, action] = useActionState(portalSetPassword, null);
  return <form action={action} className="mt-6 space-y-4">
    <label className="block text-sm font-medium text-secondary">{first ? "Clave actual (últimos 4 dígitos de tu cédula)" : "Clave actual"}
      <input required type="password" name="current" autoComplete="current-password" maxLength={128} className={input}/></label>
    <label className="block text-sm font-medium text-secondary">Clave nueva (mínimo 8 caracteres)
      <input required type="password" name="next" autoComplete="new-password" minLength={8} maxLength={128} className={input}/></label>
    <label className="block text-sm font-medium text-secondary">Repite la clave nueva
      <input required type="password" name="confirm" autoComplete="new-password" minLength={8} maxLength={128} className={input}/></label>
    {state?.error && <p role="alert" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{state.error}</p>}
    <SubmitButton className="km-primary w-full">Guardar clave</SubmitButton>
  </form>;
}
