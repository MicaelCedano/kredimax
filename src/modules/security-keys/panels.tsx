"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { KeyRound, ShieldCheck, Trash2, Users } from "lucide-react";
import { PreservedActionForm } from "@/components/forms/preserved-action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { Feedback } from "@/components/ui/feedback";
import { PanelHeading } from "@/components/ui/panel-heading";
import { accountRoles } from "@/modules/account/roles";
import { removeSecurityKey, saveSecurityKeyPolicy } from "./actions";
import { SENSITIVE_ACTIONS, actionFromState } from "./catalog";
import { assertKey, ceremonyMessage, registerKey } from "./ceremony";
import { confirmWithSecurityKey } from "./client";

export type KeyRow = { id: string; name: string; rpId: string; createdAt: string; lastUsedAt: string | null };
export type TeamMember = { userId: string; name: string; role: string; keys: { id: string; name: string }[] };

const date = new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "America/Santo_Domingo" });
const panel = "km-panel min-w-0 p-5 sm:p-7";
const removeMessages = { "last-admin-key": "Es la última llave de administrador y la exigencia está activa. Registra otra o apaga la exigencia antes de eliminarla." };

function RemoveKey({ id, name }: { id: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" aria-label={`Eliminar ${name}`} onClick={() => setConfirming(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-danger hover:bg-danger-soft"><Trash2 size={14} aria-hidden/>Eliminar</button>;
  return <PreservedActionForm secured action={removeSecurityKey} messages={removeMessages} className="flex flex-wrap items-center gap-2">
    <input type="hidden" name="keyId" value={id}/>
    <SubmitButton className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-danger-line px-3 text-xs font-semibold text-danger hover:bg-danger-soft">Sí, eliminar</SubmitButton>
    <button type="button" onClick={() => setConfirming(false)} className="min-h-10 rounded-lg px-3 text-xs font-semibold text-secondary hover:bg-soft">No</button>
  </PreservedActionForm>;
}

export function OwnKeysPanel({ keys, rpId, enforced }: { keys: KeyRow[]; rpId: string; enforced: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"register" | "test" | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const usable = keys.filter((key) => key.rpId === rpId);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "").trim();
    setBusy("register"); setNotice(null);
    let result = await registerKey(name);
    const required = actionFromState(result);
    // Con la exigencia activa, una llave nueva solo se agrega confirmando con una ya registrada.
    if (required) result = await confirmWithSecurityKey(required) ? await registerKey(name) : "cancelled";
    setBusy(null);
    if (result === "ok") { form.reset(); router.replace("/perfil/llaves?estado=registrada"); router.refresh(); }
    else setNotice({ tone: "error", text: ceremonyMessage(result) });
  }

  async function test() {
    setBusy("test"); setNotice(null);
    const result = await assertKey(null);
    setBusy(null);
    setNotice(result === "ok" ? { tone: "success", text: "Tu llave funciona correctamente." } : { tone: "error", text: ceremonyMessage(result) });
    if (result === "ok") router.refresh();
  }

  return <section className={panel}>
    <PanelHeading title="Mis llaves" description="Lo ideal son dos: una de uso diario y otra guardada en un lugar seguro." icon={KeyRound} inset="settings"/>
    {keys.length ? <ul className="mb-5 divide-y divide-line">{keys.map((key) => <li key={key.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0"><p className="text-sm font-semibold text-ink">{key.name}</p><p className="mt-0.5 text-xs text-muted">Registrada el {date.format(new Date(key.createdAt))}{key.lastUsedAt ? ` · Usada por última vez el ${date.format(new Date(key.lastUsedAt))}` : " · Sin usar todavía"}</p>{key.rpId !== rpId && <p className="mt-1 text-xs text-warning">Se registró en {key.rpId}. No funciona en esta dirección: elimínala y regístrala de nuevo.</p>}</div>
      <RemoveKey id={key.id} name={key.name}/>
    </li>)}</ul> : <p className="mb-5 text-sm leading-6 text-muted">Todavía no tienes llaves. Cuando la tengas en mano, ponle un nombre, pulsa «Registrar llave» y tócala cuando parpadee.{enforced ? " La exigencia está activa, así que un administrador debe apagarla un momento para que registres tu primera llave." : ""}</p>}
    <form onSubmit={register} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <label className="block flex-1 text-xs font-semibold text-secondary">Nombre de la llave<input name="name" required maxLength={60} placeholder="Ej. YubiKey de uso diario" className="km-input mt-1.5 w-full"/></label>
      <button type="submit" disabled={busy !== null} className="km-primary disabled:opacity-60">{busy === "register" ? "Toca tu llave…" : "Registrar llave"}</button>
      {usable.length > 0 && <button type="button" onClick={test} disabled={busy !== null} className="km-secondary disabled:opacity-60">{busy === "test" ? "Toca tu llave…" : "Probar"}</button>}
    </form>
    {notice && <Feedback tone={notice.tone} className="mt-4">{notice.text}</Feedback>}
  </section>;
}

export function PolicyPanel({ enforced, actions, ownKeys, withoutKey }: { enforced: boolean; actions: string[]; ownKeys: number; withoutKey: string[] }) {
  const [on, setOn] = useState(enforced);
  return <section className={panel}>
    <PanelHeading title="Cuándo se pide la llave" description="Vale para toda la empresa. Cada toque autoriza una sola acción." icon={ShieldCheck} inset="settings">
      <span className={`rounded-md px-2.5 py-1 text-xs font-semibold ${enforced ? "bg-positive-soft text-positive" : "bg-soft text-secondary"}`}>{enforced ? "Activa" : "Apagada"}</span>
    </PanelHeading>
    <PreservedActionForm secured action={saveSecurityKeyPolicy} className="space-y-5" messages={{
      "no-actions": "Marca al menos una acción para activar la exigencia.",
      forbidden: "Solo un administrador puede cambiar esto.",
    }}>
      <fieldset><legend className="text-xs font-semibold text-secondary">Acciones que la piden</legend>
        <div className="mt-2 divide-y divide-line rounded-xl border border-line">{SENSITIVE_ACTIONS.map((action) => <label key={action.key} className="flex items-start gap-3 px-4 py-3"><input type="checkbox" name="actions" value={action.key} defaultChecked={actions.includes(action.key)} className="mt-1 accent-blue-700"/><span><span className="block text-sm font-medium text-ink">{action.label}</span><span className="block text-xs leading-5 text-muted">{action.detail}</span></span></label>)}</div>
      </fieldset>
      <label className={`flex items-start gap-3 rounded-xl border border-accent-line bg-accent-soft p-4 ${ownKeys || enforced ? "" : "opacity-60"}`}><input type="checkbox" name="enforced" value="on" checked={on} disabled={!ownKeys && !enforced} onChange={(event) => setOn(event.target.checked)} className="mt-1 accent-blue-700"/><span className="text-accent"><span className="block text-sm font-semibold">Exigir la llave en estas acciones</span><span className="block text-xs leading-5">{ownKeys || enforced ? "Para activarla o apagarla tendrás que tocar tu llave. Así compruebas que funciona antes de exigirla." : "Primero registra tu llave arriba."}</span></span></label>
      {on && ownKeys === 1 && <Feedback tone="warning">Tienes una sola llave. Si la pierdes no podrás aprobar nada hasta recuperarte desde la base de datos. Registra una segunda antes de activar.</Feedback>}
      {on && withoutKey.length > 0 && <Feedback tone="warning">Sin llave registrada: {withoutKey.join(", ")}. No podrán hacer las acciones marcadas mientras la exigencia esté activa.</Feedback>}
      <SubmitButton className="km-primary">Guardar</SubmitButton>
    </PreservedActionForm>
  </section>;
}

export function TeamKeysPanel({ team }: { team: TeamMember[] }) {
  if (!team.length) return null;
  return <section className={panel}>
    <PanelHeading title="Llaves del equipo" description="Cada persona registra la suya en esta misma página, con su usuario: kredimax.com.do/perfil/llaves" icon={Users} inset="settings"/>
    <ul className="divide-y divide-line">{team.map((member) => <li key={member.userId} className="py-3">
      <p className="text-sm font-semibold text-ink">{member.name} <span className="font-normal text-muted">· {accountRoles[member.role] ?? member.role}</span></p>
      {member.keys.length ? member.keys.map((key) => <div key={key.id} className="mt-1 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-secondary">{key.name}</span><RemoveKey id={key.id} name={`${key.name} de ${member.name}`}/></div>) : <p className="mt-0.5 text-xs text-muted">Sin llave</p>}
    </li>)}</ul>
  </section>;
}
