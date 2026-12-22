import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { MoneyInput } from "@/components/forms/money-input";
import { PreservedActionForm } from "@/components/forms/preserved-action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { deleteCustomerLevel, reorderLevels, saveCustomerLevel } from "./actions";
import type { LevelRow } from "./data.server";
import { LEVEL_ICONS, LEVEL_TERM_CHOICES } from "./terms";

export const LEVEL_MESSAGES: Record<string, string> = {
  invalid: "Revisa los datos: el nombre (2 a 40 letras), el inicial (0 a 100%), el límite y los requisitos.",
  "invalid-default": "Elige un nivel activo como nivel inicial.",
  "name-taken": "Ya existe un nivel con ese nombre.",
  "is-default": "Ese es el nivel inicial de los clientes nuevos. Elige otro nivel inicial antes de desactivarlo o eliminarlo.",
  "last-active": "Debe quedar al menos un nivel activo.",
  "has-history": "Este nivel tiene clientes o historial, así que no se puede eliminar. Puedes desactivarlo para que deje de usarse.",
  "not-found": "Ese nivel ya no existe. Recarga la página.",
  "save-error": "No se pudo guardar. Tus datos siguen en el formulario; vuelve a intentar.",
  forbidden: "Solo un administrador puede cambiar el programa de niveles.",
  unavailable: "No se pudo verificar tu acceso. Vuelve a intentar.",
};

const input = "km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal";
const label = "block text-xs font-semibold text-secondary";

export function LevelForm({ level, nextSort }: { level?: LevelRow; nextSort?: number }) {
  const terms = level?.allowedTerms ?? [...LEVEL_TERM_CHOICES];
  return <PreservedActionForm secured action={saveCustomerLevel} className="space-y-4" messages={LEVEL_MESSAGES}>
    <input type="hidden" name="levelId" value={level?.id ?? ""}/>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={label}>Nombre<input required name="name" minLength={2} maxLength={40} defaultValue={level?.name ?? ""} className={input}/></label>
      <label className={label}>Color<input required type="color" name="color" defaultValue={level?.color ?? "#CD7F32"} className="mt-1 h-[38px] w-full rounded-lg border border-field-border bg-surface p-1"/></label>
      <label className={label}>Ícono<select name="icon" defaultValue={level?.icon ?? "star"} className={input}>{LEVEL_ICONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}</select></label>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className={label}>Inicial mínimo (%)<input required type="number" name="minDownPaymentPercent" min="0" max="100" step="0.01" defaultValue={level?.minDownPaymentPercent ?? "30.00"} className={input}/></label>
      <label className={label}>Límite de crédito (RD$)<MoneyInput required type="number" name="maxCreditLimit" min="0" step="0.01" defaultValue={level?.maxCreditLimit ?? "0.00"} className={input}/></label>
      <label className={label}>Financiamientos completados para subir<input required type="number" name="requiredCompletedLoans" min="0" max="1000" step="1" defaultValue={level?.requiredCompletedLoans ?? 0} className={input}/></label>
      <label className={label}>Pagos puntuales requeridos (%)<input required type="number" name="requiredOnTimePercent" min="0" max="100" step="0.01" defaultValue={level?.requiredOnTimePercent ?? "0.00"} className={input}/></label>
    </div>
    <fieldset><legend className="text-xs font-semibold text-secondary">Plazos autorizados</legend><div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">{LEVEL_TERM_CHOICES.map((term) => <label key={term} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs text-secondary"><input type="checkbox" name="allowedTerms" value={term} defaultChecked={terms.includes(term)} className="accent-blue-700"/>{term} meses</label>)}</div><p className="mt-1.5 text-[11px] text-muted">Solo se ofrecen los plazos que además estén habilitados en Parámetros de financiamiento.</p></fieldset>
    <label className={label}>Beneficios (uno por línea, máximo 8)<textarea name="perks" rows={3} maxLength={1000} defaultValue={(level?.perks ?? []).join("\n")} className={input}/></label>
    <label className="flex items-center gap-2 text-xs font-semibold text-secondary"><input type="checkbox" name="active" defaultChecked={level?.active ?? true} className="accent-blue-700"/>Nivel activo (si lo desactivas deja de usarse para promociones y asignaciones)</label>
    <SubmitButton className="km-primary inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">{level ? "Guardar nivel" : "Crear nivel"}</SubmitButton>
    {nextSort ? <span className="sr-only">Posición {nextSort}</span> : null}
  </PreservedActionForm>;
}

export function LevelOrderControls({ level, first, last }: { level: LevelRow; first: boolean; last: boolean }) {
  return <div className="flex items-center gap-1">
    {([["up", ArrowUp, first, "Subir"], ["down", ArrowDown, last, "Bajar"]] as const).map(([direction, Icon, disabled, name]) =>
      <PreservedActionForm secured key={direction} action={reorderLevels} messages={LEVEL_MESSAGES}>
        <input type="hidden" name="levelId" value={level.id}/><input type="hidden" name="direction" value={direction}/>
        <button type="submit" disabled={disabled} aria-label={`${name} ${level.name} en la jerarquía`} className="grid size-8 place-items-center rounded-lg border border-line text-secondary hover:bg-subtle disabled:opacity-40"><Icon size={15}/></button>
      </PreservedActionForm>)}
  </div>;
}

export function DeleteLevelForm({ level }: { level: LevelRow }) {
  return <PreservedActionForm secured action={deleteCustomerLevel} messages={LEVEL_MESSAGES}>
    <input type="hidden" name="levelId" value={level.id}/>
    <SubmitButton className="inline-flex items-center gap-1.5 rounded-lg border border-danger-line px-3 py-2 text-xs font-semibold text-danger hover:bg-danger-soft"><Trash2 size={14}/>Eliminar nivel</SubmitButton>
  </PreservedActionForm>;
}
