import { ClipboardList } from "lucide-react";
import { PreservedActionForm } from "@/components/forms/preserved-action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { Feedback } from "@/components/ui/feedback";
import { PanelHeading } from "@/components/ui/panel-heading";
import { addIsoCalendarDays, isoDateInTimeZone } from "@/lib/business-date";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { recordCollectionActivity } from "@/modules/customers/activity-actions";
import { promiseDate as shortDate } from "@/modules/customers/promise-labels";

type Row = { id: string; kind: string; note: string; follow_up_date: string | null; closed_at: string | null; created_by_name: string; created_at: string };

const kinds: Record<string, string> = { call: "Llamada", whatsapp: "WhatsApp", visit: "Visita", note: "Nota" };
const messages = {
  forbidden: "No tienes permiso para registrar gestiones de este cliente.",
  invalid: "Escribe qué pasó y revisa la fecha.",
  invalid_kind: "Selecciona el tipo de gestión.",
  invalid_note: "La nota es obligatoria y admite hasta 500 caracteres.",
  invalid_date: "El seguimiento debe estar entre hoy y los próximos 90 días.",
};

export async function CollectionActivityPanel({ customerId, saved }: { customerId: string; saved: boolean }) {
  const [read, record] = await Promise.all([getTenantAccess("payments.read"), getTenantAccess("payments.record")]);
  if (!read.ok) return null;
  const tenantId = read.membership.tenant_id;
  const [history, customer] = await Promise.all([
    read.supabase.from("collection_activities").select("id,kind,note,follow_up_date,closed_at,created_by_name,created_at")
      .eq("tenant_id", tenantId).eq("customer_id", customerId).order("created_at", { ascending: false }).limit(20),
    read.supabase.from("customers").select("branch_id").eq("tenant_id", tenantId).eq("id", customerId).maybeSingle(),
  ]);
  const rows = (history.data ?? []) as Row[];
  const canRecord = record.ok &&
    (record.membership.role === "tenant_admin" || !record.membership.branch_id || customer.data?.branch_id === record.membership.branch_id);
  const today = isoDateInTimeZone(new Date());
  const field = "km-input mt-1 w-full";

  return <section id="gestiones" className="km-panel mb-6 scroll-mt-24 overflow-hidden">
    <PanelHeading title="Gestiones de cobro" icon={ClipboardList} description="Llamadas, mensajes y visitas, con la próxima fecha de seguimiento."/>
    <div className="flex flex-col gap-4 p-4 sm:p-5">
      {saved && <Feedback tone="success">Gestión registrada.</Feedback>}
      {history.error || customer.error ? <Feedback tone="error">No se pudieron consultar las gestiones de cobro.</Feedback> : <>
        {canRecord && <PreservedActionForm action={recordCollectionActivity} messages={messages} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[150px_minmax(0,1fr)_180px_auto]">
          <input type="hidden" name="customerId" value={customerId}/>
          <label className="text-xs font-semibold text-secondary">Tipo<select name="kind" className={field}>{Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="text-xs font-semibold text-secondary">Qué pasó<input name="note" required maxLength={500} placeholder="Ej. no contestó" className={field}/></label>
          <label className="text-xs font-semibold text-secondary">Volver a contactar (opcional)<input type="date" name="followUpDate" min={today} max={addIsoCalendarDays(today, 90)} className={field}/></label>
          <SubmitButton className="km-primary">Guardar gestión</SubmitButton>
        </PreservedActionForm>}
        {canRecord && rows.some((row) => row.follow_up_date && !row.closed_at) && <p className="text-[11px] text-muted">Al guardar otra gestión, el seguimiento pendiente se da por hecho.</p>}
        {rows.length ? <ul className="flex flex-col divide-y divide-line">{rows.map((row) => <li key={row.id} className="py-3 text-xs">
          <p className="break-words font-semibold text-ink">{kinds[row.kind]}: {row.note}</p>
          <p className="mt-1 text-muted">{row.created_by_name} · {shortDate(isoDateInTimeZone(new Date(row.created_at)))}</p>
          {row.follow_up_date && <p className={`mt-1 ${!row.closed_at && row.follow_up_date <= today ? "text-danger" : "text-secondary"}`}>Seguimiento {shortDate(row.follow_up_date)} · {row.closed_at ? "atendido" : "pendiente"}</p>}
        </li>)}</ul> : <p className="text-xs text-muted">Sin gestiones registradas.</p>}
      </>}
    </div>
  </section>;
}
