import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, TrendingUp } from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { formatDop } from "@/lib/format-money";
import { getPortalSession } from "@/lib/portal/auth.server";
import { loadPortalProfile } from "@/lib/portal/profile.server";
import { LevelBadge } from "@/modules/levels/level-badge";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi perfil | KrediMax Cliente" };

const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
function day(iso: string) { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${months[m - 1]} ${y}`; }

export default async function PortalProfilePage() {
  const session = await getPortalSession();
  if (!session) redirect("/cliente/entrar");
  if (session.mustChange) redirect("/cliente/clave");
  const profile = await loadPortalProfile(session.customerId).catch(() => null);
  const level = profile?.level ?? null;
  const used = level && level.creditLimit > 0 ? Math.min(100, (level.usedCredit / level.creditLimit) * 100) : 0;

  return <div className="min-h-screen bg-canvas">
    <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
      <BrandLogo className="!w-[130px]"/>
      <Link href="/cliente" className="inline-flex items-center gap-1 text-sm font-medium text-accent"><ArrowLeft size={16} aria-hidden/>Inicio</Link>
    </div></header>
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <h1 className="text-xl font-bold tracking-tight text-ink">Mi perfil</h1>
      {!profile ? <p className="km-panel p-5 text-sm text-muted">No pudimos cargar tu perfil. Inténtalo otra vez en unos minutos.</p> : <>
        <section className="km-panel p-5">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-muted">Nombre</dt><dd className="font-medium text-ink">{profile.name}</dd></div>
            <div><dt className="text-xs text-muted">Cédula</dt><dd className="font-medium text-ink">{profile.cedula}</dd></div>
            {profile.phone && <div><dt className="text-xs text-muted">Teléfono</dt><dd className="font-medium text-ink">{profile.phone}</dd></div>}
            {profile.address && <div><dt className="text-xs text-muted">Dirección</dt><dd className="font-medium text-ink">{profile.address}</dd></div>}
            {profile.seller && <div><dt className="text-xs text-muted">Tu vendedor</dt><dd className="font-medium text-ink">{profile.seller}</dd></div>}
            <div><dt className="text-xs text-muted">Cliente desde</dt><dd className="font-medium text-ink">{day(profile.since)}</dd></div>
          </dl>
        </section>
        {level && <section className="km-panel p-5">
          <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-ink">Mi nivel</h2><LevelBadge name={level.name} color={level.color} icon={level.icon} size="lg"/></div>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-xs text-muted">Línea de crédito</dt><dd className="text-lg font-bold text-ink">{formatDop(level.creditLimit)}</dd></div>
            <div><dt className="text-xs text-muted">Crédito disponible</dt><dd className="text-lg font-bold text-positive">{formatDop(level.availableCredit)}</dd></div>
            <div><dt className="text-xs text-muted">Crédito usado</dt><dd className="font-semibold text-ink">{formatDop(level.usedCredit)}</dd></div>
            <div><dt className="text-xs text-muted">Inicial mínimo</dt><dd className="font-semibold text-ink">{level.minDownPaymentPercent}%</dd></div>
          </dl>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={`Crédito usado ${Math.round(used)}%`}><div className="h-full rounded-full bg-accent" style={{ width: `${used}%` }}/></div>
          {level.allowedTerms.length > 0 && <p className="mt-2 text-xs text-muted">Plazos disponibles: {level.allowedTerms.join(", ")} meses</p>}
          {level.perks.length > 0 && <div className="mt-4"><p className="text-xs font-semibold text-secondary">Beneficios</p><ul className="mt-1.5 flex flex-wrap gap-2">{level.perks.map((perk) => <li key={perk} className="rounded-full bg-accent-soft px-3 py-1 text-xs text-accent">{perk}</li>)}</ul></div>}
          <div className="mt-5 rounded-xl border border-line p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><TrendingUp size={16} className="text-accent" aria-hidden/>{level.next ? `Camino a ${level.next.name}` : "Estás en el nivel más alto"}</p>
            {level.next && <>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, level.next.progressPercent)}%` }}/></div>
              <p className="mt-1.5 text-xs text-muted">{Math.round(level.next.progressPercent)}% · {level.next.name}: línea de {formatDop(level.next.creditLimit)} e inicial de {level.next.minDownPaymentPercent}%</p>
              {level.next.pending.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-secondary">{level.next.pending.map((item) => <li key={item}>{item}</li>)}</ul>}
            </>}
            <p className="mt-3 text-[11px] text-muted">Financiamientos completados: {level.completedLoans} · Pagos puntuales: {level.onTimePercent === null ? "sin historial" : `${level.onTimePercent}%`}</p>
          </div>
        </section>}
      </>}
    </main>
  </div>;
}
