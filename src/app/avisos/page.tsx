import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { PanelHeading } from "@/components/ui/panel-heading";
import { EmptyState } from "@/components/ui/empty-state";
import { Feedback } from "@/components/ui/feedback";
import { formatDopCents } from "@/lib/format-money";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { loadNoticeData } from "@/modules/notices/data.server";
import { loadNoticeBoard } from "@/modules/notices/pending.server";
import { EVENT_LABELS, UPCOMING_DAYS } from "@/modules/notices/pending";
import { NoticeWhatsapp } from "@/modules/notices/notice-whatsapp";
import { NoticeReply } from "@/modules/notices/notice-reply";
import { NO_REPLY_AFTER_HOURS } from "@/modules/notices/pending.server";
import { checkNoticePhone } from "@/lib/validation/company-phone";

const dateTime = new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santo_Domingo" });
const shortDate = (iso: string) => iso.split("-").reverse().join("/");

export default async function NoticesPage({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const [{ vista }, access] = await Promise.all([searchParams, getTenantAccess("customers.read")]);
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  const shell = (body: React.ReactNode) => <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px]">{body}</main></div>;
  if (!access.ok) return shell(<p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">Tu usuario necesita permiso para consultar clientes.</p>);

  const unansweredView = vista === "sin-respuesta";
  const sentView = vista === "enviados" || unansweredView;
  let board: Awaited<ReturnType<typeof loadNoticeBoard>> | null = null;
  try { board = await loadNoticeBoard(access); } catch { board = null; }
  const customers = board ? [...new Set(board.events.map((event) => event.customerId))].map((id) => ({ id, name: board.customerById.get(id)?.name ?? "Cliente" })) : [];
  const notices = board && !sentView ? await loadNoticeData(access, customers) : null;
  const tab = (active: boolean) => `inline-flex min-h-10 items-center rounded-lg border px-4 text-sm font-semibold ${active ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-secondary hover:border-accent-line"}`;

  return shell(<>
    <div className="mb-6"><p className="text-xs font-semibold uppercase tracking-[.14em] text-accent">Cobros · WhatsApp</p><h1 className="mt-1 text-[26px] font-bold tracking-[-.6px] text-ink">Avisos por WhatsApp</h1><p className="mt-1 text-sm text-muted">Clientes a quienes todavía no se les ha enviado el aviso, y constancia de los ya enviados.</p></div>
    <nav aria-label="Vista de avisos" className="mb-5 flex flex-wrap gap-2">
      <Link href="/avisos" aria-current={!sentView ? "page" : undefined} className={tab(!sentView)}>Pendientes{board ? ` (${board.events.length})` : ""}</Link>
      <Link href="/avisos?vista=enviados" aria-current={sentView && !unansweredView ? "page" : undefined} className={tab(sentView && !unansweredView)}>Enviados</Link>
      <Link href="/avisos?vista=sin-respuesta" aria-current={unansweredView ? "page" : undefined} className={tab(unansweredView)}>Sin respuesta{board ? ` (${board.unanswered.length})` : ""}</Link>
    </nav>
    {!board ? <Feedback tone="error">No se pudieron consultar los avisos. Inténtalo otra vez.</Feedback> : sentView ? <section className="km-panel overflow-hidden">
      <PanelHeading title={unansweredView ? "Clientes sin respuesta" : "Avisos enviados"} description={unansweredView ? `Avisos enviados que el cliente no respondió, o que llevan más de ${NO_REPLY_AFTER_HOURS} horas sin respuesta registrada.` : "Los 200 más recientes, con quién los envió, cuándo y si el cliente respondió."} icon={MessageCircle}/>
      {(unansweredView ? board.unanswered : board.sent).length ? <div className="overflow-x-auto"><table className="km-table min-w-[820px]"><thead><tr><th>Cliente</th><th>Aviso</th><th>Enviado por</th><th>Fecha y hora</th><th>Respuesta del cliente</th></tr></thead><tbody>{(unansweredView ? board.unanswered : board.sent).map((row) => <tr key={row.id}>
        <td><Link href={`/clientes/${row.customerId}`} className="font-semibold text-accent">{row.customerName}</Link></td>
        <td className="text-xs">{row.eventKind ? EVENT_LABELS[row.eventKind as keyof typeof EVENT_LABELS] ?? row.eventKind : row.templateKey.replaceAll("_", " ")}</td>
        <td className="text-xs">{row.sentByName ?? "Usuario"}</td>
        <td className="text-xs">{dateTime.format(new Date(row.sentAt))}</td>
        <td><NoticeReply noticeId={row.id} status={row.replyStatus} note={row.replyNote}/></td>
      </tr>)}</tbody></table></div> : <EmptyState title={unansweredView ? "No hay clientes sin respuesta" : "Aún no hay avisos enviados"} description={unansweredView ? "Todos los avisos enviados tienen respuesta registrada o son de hoy." : "Cuando abras WhatsApp desde Pendientes y pulses «Marcar como enviado», aparecerán aquí."}/>}
    </section> : <section className="km-panel overflow-hidden">
      <PanelHeading title="Avisos pendientes" description={`Cuotas que vencen en los próximos ${UPCOMING_DAYS} días, cuotas vencidas y clientes con mora que aún no tienen aviso confirmado.`} icon={MessageCircle}/>
      {board.events.length && notices ? <ul className="divide-y divide-line">{board.events.map((event) => {
        const customer = board.customerById.get(event.customerId);
        const vars = notices.vars[event.customerId];
        // undefined: no se pudo leer el contrato, así que no se compara.
        const contractPhone = board.contractPhoneByLoan.has(event.loanId) ? board.contractPhoneByLoan.get(event.loanId) ?? null : undefined;
        const phoneCheck = checkNoticePhone(customer?.phone, contractPhone);
        return <li key={`${event.customerId}-${event.kind}`} className="flex flex-col gap-2 px-4 py-4 sm:px-5 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <Link href={`/clientes/${event.customerId}`} className="font-semibold text-ink hover:text-accent">{customer?.name ?? "Cliente"}</Link>
            <p className="mt-1 text-xs text-muted">{customer?.phone ?? "Sin teléfono"}</p>
            {phoneCheck.kind === "company" && <p role="alert" className="mt-1 text-xs font-semibold text-danger">Ese teléfono es de KrediMax ({phoneCheck.label}), no del cliente. Corrígelo en su ficha.</p>}
            {phoneCheck.kind === "contract-mismatch" && <p role="alert" className="mt-1 text-xs font-semibold text-warning">No coincide con el teléfono del contrato: {phoneCheck.contractPhone}.</p>}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-secondary">
              <span className={`rounded-full border px-2 py-0.5 font-semibold ${event.kind === "recordatorio" ? "border-accent-line bg-accent-soft text-accent" : "border-danger-line bg-danger-soft text-danger"}`}>{EVENT_LABELS[event.kind]}</span>
              <span>{event.kind === "aviso_mora" ? "Mora" : "Cuota"}: <b>{formatDopCents(event.amountCents)}</b></span>
              <span>Vence: {shortDate(event.dueDate)}</span>
              {event.daysLate > 0 && <span className="text-danger">{event.daysLate} días de atraso</span>}
            </p>
            {event.state === "opened" && <p className="mt-2 text-[11px] font-semibold text-warning">Abierto en WhatsApp, falta confirmar el envío.</p>}
          </div>
          {vars && <NoticeWhatsapp customerId={event.customerId} loanId={event.loanId} phone={customer?.phone ?? null} contractPhone={contractPhone} templates={notices.templates} vars={vars} defaultTemplate={event.kind} installmentId={event.installmentId} eventKind={event.kind} noticeId={event.noticeId} label={event.state === "opened" ? "Confirmar o reenviar" : "Enviar aviso"}/>}
        </li>;
      })}</ul> : <EmptyState title="No hay avisos pendientes" description="Todos los clientes con cuotas por vencer, vencidas o con mora ya tienen su aviso confirmado."/>}
    </section>}
  </>);
}
