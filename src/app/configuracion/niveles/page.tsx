import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Medal, RefreshCw } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { PreservedActionForm } from "@/components/forms/preserved-action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { PanelHeading } from "@/components/ui/panel-heading";
import { formatDop } from "@/lib/format-money";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { evaluateAllLevels, saveLevelProgramSettings } from "@/modules/levels/actions";
import { loadLevelProgram } from "@/modules/levels/data.server";
import { LevelBadge } from "@/modules/levels/level-badge";
import { DeleteLevelForm, LEVEL_MESSAGES, LevelForm, LevelOrderControls } from "@/modules/levels/level-forms";

const SUCCESS: Record<string, string> = {
  "programa-guardado": "El programa de niveles quedó guardado y auditado.",
  "nivel-guardado": "El nivel quedó guardado y auditado. Solo afecta los financiamientos nuevos.",
  "nivel-creado": "El nivel quedó creado y auditado.",
  "orden-guardado": "La jerarquía quedó guardada.",
  "nivel-eliminado": "El nivel quedó eliminado.",
  evaluados: "Se evaluaron todos los clientes.",
};
const input = "km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal";

export default async function LevelProgramPage({ searchParams }: { searchParams: Promise<{ estado?: string; cambios?: string }> }) {
  const [{ estado, cambios }, access] = await Promise.all([searchParams, getTenantAccess("settings.manage")]);
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  if (!access.ok) return <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-5 py-10 lg:ml-[244px]"><p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">Solo un administrador puede cambiar el programa de niveles.</p><Link href="/" className="mt-4 inline-flex text-sm font-semibold text-accent">Volver al dashboard</Link></main></div>;
  const program = await loadLevelProgram(access);
  const message = estado ? (estado === "evaluados" ? `Se evaluaron todos los clientes: ${Number(cambios) || 0} cambio(s) de nivel.` : SUCCESS[estado]) : null;

  return <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px]">
    <Link href="/configuracion" className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-accent"><ArrowLeft size={15}/>Volver a Configuración</Link>
    <div className="mb-6"><p className="text-xs font-semibold uppercase tracking-[.14em] text-accent">Administración · KrediMax</p><h1 className="mt-1 text-[26px] font-bold tracking-[-.6px] text-ink">Programa de niveles de clientes</h1><p className="mt-1 max-w-3xl text-sm text-muted">Cada nivel define el inicial mínimo, el límite de crédito y los plazos. Los cambios solo afectan los financiamientos nuevos: los contratos existentes nunca se modifican. Todo queda auditado.</p></div>
    {message && <p role="status" className="mb-4 rounded-lg border border-positive-line bg-positive-soft px-4 py-3 text-sm text-positive">{message}</p>}
    {!program ? <p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">No se pudo leer el programa de niveles.</p> : (
      <div className="grid max-w-6xl gap-6">
        <section className="km-panel rounded-xl border border-line bg-surface p-5 sm:p-7">
          <PanelHeading title="Reglas del programa" description="Activa o desactiva el programa y decide cuándo se sube o se baja de nivel." icon={Medal} inset="settings"/>
          <PreservedActionForm secured action={saveLevelProgramSettings} className="space-y-5" messages={LEVEL_MESSAGES}>
            <label className="flex items-start gap-3 rounded-lg border border-accent-line bg-accent-soft p-3 text-xs leading-5 text-accent"><input type="checkbox" name="enabled" defaultChecked={program.settings.enabled} className="mt-0.5 accent-blue-700"/><span><b>Programa de niveles activo.</b><br/>Si lo desactivas, las solicitudes vuelven a usar el inicial y los plazos estándar de Parámetros de financiamiento.</span></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 rounded-lg border border-line p-3 text-xs font-semibold text-secondary"><input type="checkbox" name="autoPromote" defaultChecked={program.settings.autoPromote} className="accent-blue-700"/>Subir de nivel automáticamente</label>
              <label className="flex items-center gap-2 rounded-lg border border-line p-3 text-xs font-semibold text-secondary"><input type="checkbox" name="autoDemote" defaultChecked={program.settings.autoDemote} className="accent-blue-700"/>Bajar de nivel automáticamente por mora</label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block text-xs font-semibold text-secondary">Cuotas vencidas para bajar<input required type="number" name="demoteInstallments" min="1" max="100" defaultValue={program.settings.demoteOverdueInstallments} className={input}/></label>
              <label className="block text-xs font-semibold text-secondary">…o días de atraso para bajar<input required type="number" name="demoteDays" min="1" max="3650" defaultValue={program.settings.demoteOverdueDays} className={input}/></label>
              <label className="block text-xs font-semibold text-secondary">Días sin subir tras una baja<input required type="number" name="cooldownDays" min="0" max="3650" defaultValue={program.settings.demoteCooldownDays} className={input}/></label>
              <label className="block text-xs font-semibold text-secondary">Nivel de clientes nuevos<select name="defaultLevelId" defaultValue={program.settings.defaultLevelId ?? ""} className={input}>{program.levels.filter((level) => level.active).map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}</select></label>
            </div>
            <p className="text-[11px] leading-4 text-muted">Se sube al nivel más alto cuyos requisitos se cumplan y sin cuotas vencidas. Los clientes con nivel asignado manualmente no cambian solos. La evaluación corre cada día y también al completar un financiamiento o abrir el perfil del cliente.</p>
            <SubmitButton className="km-primary inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Guardar reglas</SubmitButton>
          </PreservedActionForm>
          <PreservedActionForm action={evaluateAllLevels} className="mt-4 border-t border-line pt-4" messages={LEVEL_MESSAGES}>
            <SubmitButton className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2 text-xs font-semibold text-secondary hover:bg-subtle"><RefreshCw size={14}/>Evaluar todos los clientes ahora</SubmitButton>
          </PreservedActionForm>
        </section>

        {program.levels.map((level, index) => <section key={level.id} className="km-panel rounded-xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3"><LevelBadge name={level.name} color={level.color} icon={level.icon} size="lg"/>{!level.active && <span className="rounded-full bg-subtle px-2.5 py-1 text-[11px] font-semibold text-muted">Inactivo</span>}{program.settings.defaultLevelId === level.id && <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">Nivel inicial</span>}</div>
            <LevelOrderControls level={level} first={index === 0} last={index === program.levels.length - 1}/>
          </div>
          <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-muted">Inicial mínimo</dt><dd className="mt-0.5 text-sm font-bold text-ink">{Number(level.minDownPaymentPercent)}%</dd></div>
            <div><dt className="text-muted">Límite de crédito</dt><dd className="mt-0.5 text-sm font-bold text-ink">{formatDop(level.maxCreditLimit)}</dd></div>
            <div><dt className="text-muted">Plazos</dt><dd className="mt-0.5 text-sm font-bold text-ink">{(level.allowedTerms ?? [3, 5, 6, 8, 12]).join(", ")} meses</dd></div>
            <div><dt className="text-muted">Para llegar aquí</dt><dd className="mt-0.5 text-sm font-bold text-ink">{level.requiredCompletedLoans} completado(s) · {Number(level.requiredOnTimePercent)}% puntual</dd></div>
          </dl>
          <details className="mt-4 rounded-lg border border-line"><summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-accent">Editar nivel</summary><div className="space-y-4 border-t border-line p-4"><LevelForm level={level}/><DeleteLevelForm level={level}/></div></details>
        </section>)}

        <section className="km-panel rounded-xl border border-line bg-surface p-5 sm:p-6">
          <details><summary className="cursor-pointer text-sm font-semibold text-accent">Crear un nivel nuevo</summary><div className="mt-4"><LevelForm nextSort={program.levels.length + 1}/></div></details>
        </section>
      </div>
    )}
  </main></div>;
}
