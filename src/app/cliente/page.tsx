import { redirect } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CalendarClock, Download, KeyRound, LogOut, MessageCircle, Smartphone, UserRound } from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { formatDop } from "@/lib/format-money";
import { getPortalSession } from "@/lib/portal/auth.server";
import { loadPortalData } from "@/lib/portal/data.server";
import { buildPayInfo } from "@/lib/portal/pay";
import { loadPortalProfile, type PortalLevel } from "@/lib/portal/profile.server";
import { LevelBadge } from "@/modules/levels/level-badge";
import { portalSignOut } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi cuenta | KrediMax Cliente" };

const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
function day(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${months[m - 1]} ${y}`;
}
function paymentDay(iso: string) {
  return day(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date(iso)));
}
const methods: Record<string, string> = { cash: "Efectivo", bank_transfer: "Transferencia", card: "Tarjeta", other: "Otro", unspecified: "Pago" };
const stateLabel = { paid: "Pagada", overdue: "Atrasada", partial: "Parcial", pending: "Pendiente" } as const;
const stateClass = { paid: "text-positive", overdue: "text-danger", partial: "text-warning", pending: "text-muted" } as const;

export default async function PortalHome() {
  const session = await getPortalSession();
  if (!session) redirect("/cliente/entrar");
  if (session.mustChange) redirect("/cliente/clave");
  let data, seller: string | null = null, level: PortalLevel | null = null;
  try {
    const [loaded, profile] = await Promise.all([loadPortalData(session.customerId, session.tenantId), loadPortalProfile(session.customerId).catch(() => null)]);
    data = loaded; seller = profile?.seller ?? null; level = profile?.level ?? null;
  } catch {
    return <main id="main-content" tabIndex={-1} className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <section className="km-panel w-full max-w-[440px] p-6 text-center">
        <h1 className="text-lg font-bold text-ink">No pudimos cargar tu información</h1>
        <p className="mt-2 text-sm text-muted">Inténtalo otra vez en unos minutos.</p>
        <Link href="/cliente" className="km-primary mt-5 inline-flex">Reintentar</Link>
      </section></main>;
  }
  const pay = buildPayInfo(session.fullName, data.next, seller);
  const firstName = session.fullName.trim().split(/\s+/)[0];

  return <div className="min-h-screen bg-canvas">
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
        <BrandLogo className="!w-[130px]"/>
        <div className="flex items-center gap-1">
          <Link href="/cliente/perfil" aria-label="Mi perfil" className="grid size-10 place-items-center rounded-lg text-muted hover:bg-accent-soft"><UserRound size={18} aria-hidden/></Link>
          <Link href="/cliente/clave" aria-label="Cambiar clave" className="grid size-10 place-items-center rounded-lg text-muted hover:bg-accent-soft"><KeyRound size={18} aria-hidden/></Link>
          <form action={portalSignOut}><button aria-label="Salir" className="grid size-10 place-items-center rounded-lg text-muted hover:bg-accent-soft"><LogOut size={18} aria-hidden/></button></form>
        </div>
      </div>
    </header>
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-ink">Hola, {firstName}</h1>
        {level && <Link href="/cliente/perfil" aria-label={`Nivel ${level.name}, ver mi perfil`}><LevelBadge name={level.name} color={level.color} icon={level.icon} size="lg"/></Link>}
      </div>

      <section className="km-panel p-5">
        {data.next && <><p className="text-sm text-muted">Tu próximo pago</p>
          <p className="mt-1 text-4xl font-bold tracking-tight text-ink">{formatDop(data.next.amount)}</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-secondary"><CalendarClock size={16} aria-hidden/>{day(data.next.dueDate)}</p></>}
        {!data.loans.length && <p className="mt-3 text-sm text-muted">Todavía no tienes financiamientos activos.</p>}
        {data.loans.length > 0 && !data.next && <p className="text-base font-semibold text-positive">¡Estás al día! No tienes cuotas pendientes.</p>}
      </section>

      <section className="km-panel p-5">
        <h2 className="font-semibold text-ink">Cómo pagar</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-secondary">
          <li>Toca el botón y escríbenos por WhatsApp.</li>
          <li>Te decimos cómo hacer el pago (efectivo o transferencia).</li>
          <li>Envía tu comprobante por el mismo chat y listo.</li>
        </ol>
        <a href={pay.url} target="_blank" rel="noopener noreferrer" className="km-primary mt-4 inline-flex w-full items-center justify-center gap-2"><MessageCircle size={18} aria-hidden/>Pagar por WhatsApp</a>
        <p className="mt-2 text-center text-xs text-muted">{pay.display}</p>
      </section>

      {data.overdueCount > 0 && <p role="alert" className="flex gap-3 rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden/>
        <span>Tienes {data.overdueCount} {data.overdueCount === 1 ? "cuota atrasada" : "cuotas atrasadas"} por {formatDop(data.overdueAmount)}. Comunícate con KrediMax para ponerte al día.</span></p>}

      {data.loans.map((loan) => <section key={loan.id} className="km-panel p-5">
        <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><Smartphone size={20} aria-hidden/></span>
          <div className="min-w-0"><h2 className="truncate font-semibold text-ink">{loan.device}</h2>
            <p className="text-xs text-muted">{loan.contractNumber ? `Contrato ${loan.contractNumber} · ` : ""}{loan.status === "paid_off" ? "Pagado" : "Activo"}</p></div></div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={`Pagado ${loan.paidCount} de ${loan.installments.length} cuotas`}>
          <div className="h-full rounded-full bg-accent" style={{ width: `${loan.total > 0 ? Math.min(100, Math.round((loan.paid / loan.total) * 100)) : 0}%` }}/></div>
        <p className="mt-2 text-xs text-muted">{loan.paidCount} de {loan.installments.length} cuotas pagadas</p>
        <p className="mt-4 text-xs font-semibold text-secondary">Calendario de pagos</p>
        <ul className="divide-y divide-line text-sm">{loan.installments.map((row) => { const paid = row.state === "paid"; const strike = paid ? "line-through text-muted" : ""; return <li key={row.sequence} className="flex items-center justify-between gap-3 py-2.5">
          <span><span className={`font-medium text-ink ${strike}`}>Cuota {row.sequence}</span><span className={`block text-xs text-muted ${strike}`}>{day(row.dueDate)}</span></span>
          <span className="text-right"><span className={`font-medium text-ink ${strike}`}>{formatDop(row.due)}</span><span className={`block text-xs ${stateClass[row.state]}`}>{row.state === "pending" ? "" : stateLabel[row.state]}{row.state === "partial" ? ` · falta ${formatDop(row.remaining)}` : ""}</span></span>
        </li>; })}</ul>
      </section>)}

      <section className="km-panel p-5">
        <h2 className="font-semibold text-ink">Mis pagos</h2>
        {data.payments.length ? <ul className="mt-2 divide-y divide-line text-sm">{data.payments.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-3">
          <span><span className="font-medium text-ink">{paymentDay(p.receivedAt)}</span><span className="block text-xs text-muted">{methods[p.method] ?? "Pago"}{p.receipt ? ` · Recibo ${p.receipt}` : ""}</span></span>
          <span className="text-right"><span className="font-semibold text-ink">{formatDop(p.amount)}</span>
            <a href={`/cliente/recibo/${p.id}`} className="mt-0.5 flex items-center justify-end gap-1 text-xs font-medium text-accent"><Download size={12} aria-hidden/>Recibo</a></span></li>)}</ul>
          : <p className="mt-2 text-sm text-muted">Aún no tienes pagos registrados.</p>}
      </section>
    </main>
  </div>;
}
