import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CalendarClock, History, KeyRound } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { Feedback } from "@/components/ui/feedback";
import { PanelHeading } from "@/components/ui/panel-heading";
import { getMemberAccess } from "@/lib/security/tenant-access";
import { accountRoles } from "@/modules/account/roles";
import { closedReason, describeCashHours, formatInstantHour, type CashAccess, type CashDay } from "@/modules/cash/hours";
import { CancelExtension, CashHoursDialog, ExtensionForm } from "@/modules/cash/hours-panels";

type Person = { userId: string; name: string; role: string; status: string; access: CashAccess; hours: CashDay[] };
type Extension = { id: string; name: string; grantedBy: string; minutes: number; reason: string | null; endsAt: string; createdAt: string; cancelled: boolean; active: boolean };
type Overview = { hasKey: boolean; team: Person[]; extensions: Extension[] };

const moment = new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santo_Domingo" });
const panel = "km-panel min-w-0 p-5 sm:p-7";
const duration = (minutes: number) => minutes < 60 ? `${minutes} minutos` : `${minutes / 60} ${minutes === 60 ? "hora" : "horas"}`;

export default async function CashHoursPage() {
  const access = await getMemberAccess();
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  const allowed = access.ok && access.membership.role === "tenant_admin";
  const { data, error } = allowed ? await access.supabase.rpc("cash_hours_overview", { p_tenant_id: access.membership.tenant_id }) : { data: null, error: null };
  const overview = data as Overview | null;
  const active = overview?.team.filter((person) => person.status === "active") ?? [];

  return <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px]">
    <Link href="/cajas" className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-accent"><ArrowLeft size={15} aria-hidden/>Volver a Cuadre de cajas</Link>
    <div className="mb-7"><h1 className="km-page-title">Horarios y prórrogas</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">La caja de cada empleado abre y cierra sola según su horario. Fuera de esas horas solo se puede cobrar con una prórroga, y la prórroga siempre pide la llave de seguridad.</p></div>
    {!allowed ? <Feedback tone="warning">Solo un administrador puede ver los horarios y dar prórrogas.</Feedback>
      : error || !overview ? <Feedback tone="warning">No se pudieron consultar los horarios. Recarga la página para volver a intentar.</Feedback>
      : <div className="max-w-3xl space-y-5">
        <section className={panel}>
          <PanelHeading title="Dar una prórroga" description="Abre la caja de un empleado por un rato fuera de su horario." icon={KeyRound} inset="settings"/>
          <ExtensionForm people={active.filter((person) => person.access.limited)} hasKey={overview.hasKey}/>
        </section>
        <section className={panel}>
          <PanelHeading title="Horario de cada empleado" description="Los administradores no tienen límite de horario." icon={CalendarClock} inset="settings"/>
          {active.length ? <ul className="divide-y divide-line">{active.map((person) => <li key={person.userId} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0 flex-1 basis-64"><p className="text-sm font-semibold text-ink">{person.name} <span className="font-normal text-muted">· {accountRoles[person.role] ?? person.role}</span></p>
              <p className="mt-1 text-xs leading-5 text-secondary">{describeCashHours(person.hours)}</p>
              <p className={`mt-1 text-xs font-medium ${!person.access.limited ? "text-warning" : person.access.open ? "text-positive" : "text-muted"}`}>{!person.access.limited ? "Puede cobrar a cualquier hora" : person.access.open ? `Abierta hasta las ${person.access.until ? formatInstantHour(person.access.until) : ""}${person.access.extended ? " · con prórroga" : ""}` : `Cerrada · ${closedReason(person.access)}`}</p></div>
            <CashHoursDialog userId={person.userId} name={person.name} hours={person.hours}/>
          </li>)}</ul> : <p className="text-sm leading-6 text-muted">Todavía no hay empleados que cobren. El horario se pone al <Link href="/usuarios" className="font-semibold text-accent">crear cada usuario</Link>.</p>}
        </section>
        {overview.extensions.length > 0 && <section className={panel}>
          <PanelHeading title="Últimas prórrogas" description="Quién la dio, a quién y hasta qué hora." icon={History} inset="settings"/>
          <ul className="divide-y divide-line">{overview.extensions.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0"><p className="text-sm font-semibold text-ink">{item.name} <span className="font-normal text-muted">· {duration(item.minutes)}</span></p><p className="mt-0.5 text-xs leading-5 text-muted">{moment.format(new Date(item.createdAt))} · hasta las {formatInstantHour(item.endsAt)} · la dio {item.grantedBy}{item.reason ? ` · ${item.reason}` : ""}</p></div>
            {item.active ? <CancelExtension id={item.id} name={item.name}/> : <span className="text-xs text-muted">{item.cancelled ? "Terminada antes" : "Terminada"}</span>}
          </li>)}</ul>
        </section>}
      </div>}
  </main></div>;
}
