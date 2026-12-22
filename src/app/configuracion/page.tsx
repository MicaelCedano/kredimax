import Link from "next/link";
import { PanelHeading } from "@/components/ui/panel-heading";
import { MoneyInput } from "@/components/forms/money-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { redirect } from "next/navigation";
import { ArrowLeft, ChevronRight, Clock, KeyRound, MessageCircle, Medal, Settings2, ShieldCheck } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { AppearanceControl } from "@/components/ui/appearance-control";
import { PreservedActionForm } from "@/components/forms/preserved-action-form";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { DEFAULT_FINANCING_SETTINGS } from "@/modules/financing/calculator";
import { saveFinancingSettings, saveLateFeeSettings } from "@/modules/financing/actions";
import { resolveCreditPolicy } from "@/modules/credit-evaluation/engine";
import { saveCreditPolicySettings } from "@/modules/credit-evaluation/actions";
import { saveNoticeTemplates } from "@/modules/notices/actions";
import { loadNoticeTemplates } from "@/modules/notices/data.server";
import { NOTICE_VARIABLES, TEMPLATE_BODY_MAX } from "@/modules/notices/templates";

const terms = DEFAULT_FINANCING_SETTINGS.allowedTerms;

export default async function FinancingSettingsPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const [{ estado }, access] = await Promise.all([searchParams, getTenantAccess("settings.manage")]);
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  if (!access.ok) return <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-5 py-10 lg:ml-[244px]"><p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">Solo un administrador puede cambiar los valores predeterminados del financiamiento.</p><Link href="/" className="mt-4 inline-flex text-sm font-semibold text-accent">Volver al dashboard</Link></main></div>;
  const { data, error } = await access.supabase
    .from("financing_settings")
    .select("down_payment_percent,annual_rate_percent,legal_expenses,allowed_terms,recovery_enabled,credit_policy,late_fee_enabled,late_fee_percent,late_fee_grace_days,late_fee_model")
    .eq("tenant_id", access.membership.tenant_id)
    .maybeSingle();
  const noticeTemplates = await loadNoticeTemplates(access);
  const allowedTerms = data?.allowed_terms ?? [...DEFAULT_FINANCING_SETTINGS.allowedTerms];
  const creditPolicy = resolveCreditPolicy(data?.credit_policy as Record<string, unknown> | null);

  return <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px] lg:px-7">
    <Link href="/" className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-accent"><ArrowLeft size={15}/>Volver al dashboard</Link>
    <div className="mb-6"><p className="text-xs font-semibold uppercase tracking-[.14em] text-accent">Administración · KrediMax</p><h1 className="mt-1 text-[26px] font-bold tracking-[-.6px] text-ink">Configuración financiera y políticas crediticias</h1><p className="mt-1 text-sm text-muted">Todos los cambios realizados por administradores quedan registrados en el historial de auditoría.</p></div>
    <section className="km-panel mb-6 flex max-w-6xl flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="text-base font-semibold text-ink">Apariencia</h2><p className="mt-1 text-sm text-muted">Elige cómo se ve KrediMax en este dispositivo.</p></div><AppearanceControl expanded/></section>
    <Link href="/configuracion/niveles" className="km-panel mb-6 flex max-w-6xl items-center justify-between gap-4 p-5 hover:bg-subtle/60"><span className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><Medal size={20} aria-hidden/></span><span><span className="block text-base font-semibold text-ink">Programa de niveles de clientes</span><span className="mt-0.5 block text-sm text-muted">Bronce, Plata, Oro y Diamante: inicial mínimo, límite de crédito, plazos y reglas de ascenso.</span></span></span><ChevronRight size={18} className="shrink-0 text-muted" aria-hidden/></Link>
    <Link href="/perfil/llaves" className="km-panel mb-6 flex max-w-6xl items-center justify-between gap-4 p-5 hover:bg-subtle/60"><span className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><KeyRound size={20} aria-hidden/></span><span><span className="block text-base font-semibold text-ink">Llaves de seguridad</span><span className="mt-0.5 block text-sm text-muted">Registra tu YubiKey y elige qué acciones sensibles la piden.</span></span></span><ChevronRight size={18} className="shrink-0 text-muted" aria-hidden/></Link>
    {estado === "guardada" && <p role="status" className="mb-4 rounded-lg border border-positive-line bg-positive-soft px-4 py-3 text-sm text-positive">Los valores predeterminados de financiamiento quedaron guardados y auditados.</p>}
    {estado === "politica-guardada" && <p role="status" className="mb-4 rounded-lg border border-positive-line bg-positive-soft px-4 py-3 text-sm text-positive">Las políticas de evaluación crediticia interna quedaron guardadas y auditadas.</p>}
    {estado === "mora-guardada" && <p role="status" className="mb-4 rounded-lg border border-positive-line bg-positive-soft px-4 py-3 text-sm text-positive">La configuración de mora quedó guardada y auditada.</p>}
    {estado === "plantillas-guardadas" && <p role="status" className="mb-4 rounded-lg border border-positive-line bg-positive-soft px-4 py-3 text-sm text-positive">Las plantillas de avisos por WhatsApp quedaron guardadas y auditadas.</p>}
    {estado && !["guardada", "politica-guardada", "mora-guardada", "plantillas-guardadas"].includes(estado) && <p role="alert" className="mb-4 rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">No se pudieron guardar los valores; revisa las ponderaciones (deben sumar 100), los umbrales y los porcentajes.</p>}
    {error ? <p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">No se pudo leer la configuración local.</p> : (
      <div className="grid max-w-6xl gap-6 xl:grid-cols-2">
        <section className="km-panel rounded-xl border border-line bg-surface p-5 sm:p-7">
          <PanelHeading title="Parámetros estándar de financiamiento" description="Inicial mínima, interés anual simple, gastos legales y plazos permitidos (DOP)." icon={Settings2} inset="settings"/>
          <PreservedActionForm secured action={saveFinancingSettings} className="space-y-5" messages={{
            "settings-invalid": "Revisa porcentajes, montos y plazos. Tus valores siguen en el formulario.",
            "settings-save-error": "No se pudieron guardar los valores. Tus datos siguen en el formulario; vuelve a intentar.",
            forbidden: "Tu rol no puede cambiar estos valores.",
            unavailable: "No se pudo verificar tu acceso. Vuelve a intentar.",
          }}>
            <div className="grid gap-4 sm:grid-cols-3"><label className="block text-xs font-semibold text-secondary">Inicial estándar (%)<input required type="number" name="downPaymentPercent" min="0.01" max="100" step="0.01" defaultValue={data?.down_payment_percent ?? DEFAULT_FINANCING_SETTINGS.downPaymentPercent} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></label><label className="block text-xs font-semibold text-secondary">Tasa anual simple (%)<input required type="number" name="annualRatePercent" min="0" max="100" step="0.01" defaultValue={Number(data?.annual_rate_percent ?? DEFAULT_FINANCING_SETTINGS.annualRatePercent).toFixed(2)} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></label><label className="block text-xs font-semibold text-secondary">Gastos legales (RD$)<MoneyInput required type="number" name="legalExpenses" min="0" step="0.01" defaultValue={data?.legal_expenses ?? DEFAULT_FINANCING_SETTINGS.legalExpenses} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></label></div>
            <fieldset><legend className="text-xs font-semibold text-secondary">Plazos disponibles</legend><div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">{terms.map((term) => <label key={term} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2.5 text-xs text-secondary"><input type="checkbox" name="allowedTerms" value={term} defaultChecked={allowedTerms.includes(term)} className="accent-blue-700"/>{term} meses</label>)}</div></fieldset>
            <label className="flex items-start gap-3 rounded-lg border border-accent-line bg-accent-soft p-3 text-xs leading-5 text-accent"><input type="checkbox" name="recoveryEnabled" value="on" defaultChecked={data?.recovery_enabled ?? DEFAULT_FINANCING_SETTINGS.recoveryEnabled} className="mt-0.5 accent-blue-700"/><span><b>Adelantar la recuperación con una diferencia máxima del 20%.</b><br/>Redistribuye el mismo total entre las primeras y las últimas cuotas, manteniéndolas en múltiplos de RD$50. La recuperación del 100% no es obligatoria. Al desactivarla, las cuotas quedan parejas.</span></label>
            <SubmitButton className="km-primary inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Guardar valores de financiamiento</SubmitButton>
          </PreservedActionForm>
        </section>

        <section className="km-panel rounded-xl border border-line bg-surface p-5 sm:p-7">
          <PanelHeading title="Políticas de evaluación crediticia interna" description="Ponderaciones del score (0–100), umbrales de riesgo y reglas de capacidad mensual." icon={ShieldCheck} inset="settings"/>
          <PreservedActionForm secured action={saveCreditPolicySettings} className="space-y-5" messages={{
            "policy-invalid": "Revisa las ponderaciones (deben sumar 100), los umbrales de riesgo y los porcentajes ingresados.",
            "policy-save-error": "No se pudo guardar la política crediticia; intenta nuevamente.",
            forbidden: "Solo un administrador puede modificar las políticas crediticias.",
          }}>
            <fieldset className="rounded-lg border border-line bg-subtle/60 p-3.5">
              <legend className="px-1 text-xs font-bold text-ink">Ponderaciones del score interno (Total = 100 pts)</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-secondary">Capacidad de pago comprobada<input required type="number" name="weightPaymentCapacity" min="0" max="100" step="1" defaultValue={creditPolicy.weights.paymentCapacity} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
                <label className="block text-xs font-semibold text-secondary">Historial de pagos en KrediMax<input required type="number" name="weightPaymentHistory" min="0" max="100" step="1" defaultValue={creditPolicy.weights.paymentHistory} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
                <label className="block text-xs font-semibold text-secondary">Estabilidad de ingresos<input required type="number" name="weightIncomeStability" min="0" max="100" step="1" defaultValue={creditPolicy.weights.incomeStability} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
                <label className="block text-xs font-semibold text-secondary">Endeudamiento actual<input required type="number" name="weightCurrentIndebtedness" min="0" max="100" step="1" defaultValue={creditPolicy.weights.currentIndebtedness} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
                <label className="block text-xs font-semibold text-secondary sm:col-span-2">Verificación de identidad y documentación<input required type="number" name="weightIdentityVerification" min="0" max="100" step="1" defaultValue={creditPolicy.weights.identityVerification} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
              </div>
            </fieldset>

            <fieldset className="rounded-lg border border-line bg-subtle/60 p-3.5">
              <legend className="px-1 text-xs font-bold text-ink">Umbrales de clasificación de riesgo (0–100)</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-secondary">Riesgo bajo (mín.)<input required type="number" name="lowRiskMin" min="50" max="100" step="1" defaultValue={creditPolicy.thresholds.lowRiskMin} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
                <label className="block text-xs font-semibold text-secondary">Moderado-bajo (mín.)<input required type="number" name="moderateLowRiskMin" min="30" max="95" step="1" defaultValue={creditPolicy.thresholds.moderateLowRiskMin} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
                <label className="block text-xs font-semibold text-secondary">Requiere revisión (mín.)<input required type="number" name="reviewRequiredMin" min="10" max="85" step="1" defaultValue={creditPolicy.thresholds.reviewRequiredMin} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal"/></label>
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-secondary">Límite endeudamiento (%)<input required type="number" name="maxDebtToIncomePercent" min="10" max="80" step="0.01" defaultValue={creditPolicy.maxDebtToIncomePercent} className="km-input mt-1 w-full rounded-lg border border-field-border px-3 py-2 text-sm font-normal"/></label>
              <label className="block text-xs font-semibold text-secondary">Plazo base evaluación<select name="defaultEvaluationTermMonths" defaultValue={String(creditPolicy.defaultEvaluationTermMonths)} className="km-input mt-1 w-full rounded-lg border border-field-border bg-surface px-3 py-2 text-sm font-normal">{terms.map((t) => <option key={t} value={t}>{t} meses</option>)}</select></label>
              <label className="block text-xs font-semibold text-secondary">Vigencia evaluación (días)<input required type="number" name="evaluationValidityDays" min="1" max="365" step="1" defaultValue={creditPolicy.evaluationValidityDays} className="km-input mt-1 w-full rounded-lg border border-field-border px-3 py-2 text-sm font-normal"/></label>
            </div>

            <div className="space-y-2 rounded-lg border border-line p-3 text-xs text-secondary">
              <p className="font-bold text-ink">Reglas para revisión manual obligatoria</p>
              <label className="flex items-center gap-2"><input type="checkbox" name="requireManualReviewOverLimit" value="on" defaultChecked={creditPolicy.requireManualReviewOverLimit} className="accent-blue-700"/>Alertar y exigir revisión manual cuando la solicitud supere el límite recomendado</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="requireManualReviewForHighRisk" value="on" defaultChecked={creditPolicy.requireManualReviewForHighRisk} className="accent-blue-700"/>Exigir revisión manual justificada cuando el cliente tenga nivel de riesgo alto</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="requireManualReviewForUnverifiedIncome" value="on" defaultChecked={creditPolicy.requireManualReviewForUnverifiedIncome} className="accent-blue-700"/>Alertar cuando los ingresos del cliente aún no estén verificados</label>
            </div>

            <SubmitButton className="km-primary inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Guardar políticas crediticias</SubmitButton>
          </PreservedActionForm>
        </section>
        <section className="km-panel rounded-xl border border-line bg-surface p-5 sm:p-7 xl:col-span-2">
          <PanelHeading title="Mora por atraso (cláusula 7 del contrato)" description="Pasados los días de gracia, cada día de atraso (una sola mora por préstamo, acumulada) cobra un porcentaje del monto financiado (0.25% diario = RD$25 por cada RD$10,000). También puedes usar un cargo único sobre la cuota." icon={Clock} inset="settings"/>
          <PreservedActionForm secured action={saveLateFeeSettings} className="space-y-5" messages={{
            "late-fee-invalid": "Revisa el porcentaje (0 a 100) y los días de gracia (0 a 365).",
            "late-fee-save-error": "No se pudo guardar la configuración de mora; intenta nuevamente.",
            forbidden: "Solo un administrador puede cambiar la mora.",
          }}>
            <label className="flex items-start gap-3 rounded-lg border border-accent-line bg-accent-soft p-3 text-xs leading-5 text-accent"><input type="checkbox" name="lateFeeEnabled" value="on" defaultChecked={data?.late_fee_enabled ?? false} className="mt-0.5 accent-blue-700"/><span><b>Cobrar mora por cuotas vencidas.</b><br/>Solo se aplica a cuotas que venzan desde el día en que se activa. Con el porcentaje en 0 no se genera ningún cargo, así que puedes dejarla habilitada y fijar el porcentaje cuando lo necesites. En modo diario la mora crece cada día de atraso (el porcentaje es diario sobre el capital financiado); en modo único cada cuota recibe un solo cargo. El administrador puede perdonarlo con motivo.</span></label>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-secondary">Modo<select name="lateFeeModel" defaultValue={data?.late_fee_model ?? "daily_per_financed"} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"><option value="daily_per_financed">Diaria sobre el monto financiado</option><option value="single_per_installment">Cargo único sobre la cuota</option></select></label>
              <label className="block text-xs font-semibold text-secondary">Porcentaje de mora (%)<input required type="number" name="lateFeePercent" min="0" max="100" step="0.01" defaultValue={Number(data?.late_fee_percent ?? 0).toFixed(2)} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></label>
              <label className="block text-xs font-semibold text-secondary">Días de gracia<input required type="number" name="lateFeeGraceDays" min="0" max="365" step="1" defaultValue={data?.late_fee_grace_days ?? 0} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></label>
            </div>
            <SubmitButton className="km-primary inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Guardar configuración de mora</SubmitButton>
          </PreservedActionForm>
        </section>
        <section className="km-panel rounded-xl border border-line bg-surface p-5 sm:p-7 xl:col-span-2">
          <PanelHeading title="Plantillas de avisos por WhatsApp" description="Textos que se rellenan solos con los datos del cliente. Desde Cobros y la ficha del cliente eliges una y WhatsApp se abre con el mensaje listo; solo pulsas enviar." icon={MessageCircle} inset="settings"/>
          <PreservedActionForm action={saveNoticeTemplates} className="space-y-5" messages={{
            "templates-invalid": "Cada plantilla necesita texto (máximo 1,000 caracteres) y solo variables de la lista, escritas entre llaves.",
            "templates-save-error": "No se pudieron guardar las plantillas; intenta nuevamente.",
            forbidden: "Solo un administrador puede cambiar las plantillas.",
          }}>
            <p className="rounded-lg border border-line bg-subtle/60 p-3 text-xs leading-5 text-secondary"><b className="text-ink">Variables disponibles:</b> {NOTICE_VARIABLES.map((item) => <span key={item.key} title={item.label} className="mr-2 inline-block"><code className="font-semibold text-accent">{`{${item.key}}`}</code></span>)}<br/>{NOTICE_VARIABLES.map((item) => `${item.key}: ${item.label.toLowerCase()}`).join(" · ")}. Si falta un dato, el mensaje muestra «—» y se avisa antes de enviar.</p>
            {noticeTemplates.map((template) => <label key={template.key} className="block text-xs font-semibold text-secondary">{template.name}<textarea required name={`body_${template.key}`} rows={4} maxLength={TEMPLATE_BODY_MAX} defaultValue={template.body} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></label>)}
            <p className="text-[11px] leading-4 text-muted">Si guardas una plantilla con su texto original, vuelve a usar el predeterminado. Cada aviso abierto queda registrado con quién, a qué cliente, qué plantilla y cuándo.</p>
            <SubmitButton className="km-primary inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Guardar plantillas</SubmitButton>
          </PreservedActionForm>
        </section>
      </div>
    )}
  </main></div>;
}

