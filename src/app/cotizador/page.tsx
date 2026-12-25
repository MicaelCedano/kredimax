import { redirect } from "next/navigation";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { loadQuoteSettings } from "@/modules/financing/quote-settings.server";
import { QuickQuote } from "@/modules/financing/quick-quote";

export default async function QuickQuotePage() {
  const access = await getTenantAccess("financing.read");
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  const shell = (body: React.ReactNode) => <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px]">{body}</main></div>;
  if (!access.ok) return shell(<p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">Tu usuario necesita permiso para consultar financiamientos.</p>);

  const settings = await loadQuoteSettings(access.supabase, access.membership.tenant_id);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
  const canCreate = (await getTenantAccess("financing.write")).ok;
  return shell(<>
    <div className="mb-6 print:hidden"><p className="text-xs font-semibold uppercase tracking-[.14em] text-accent">Financiamiento</p><h1 className="mt-1 text-[26px] font-bold tracking-[-.6px] text-ink">Cotizador rápido</h1><p className="mt-1 text-sm text-muted">Escribe el precio y mira cuánto pagaría el cliente, sin llenar la solicitud.</p></div>
    <QuickQuote settings={settings} today={today} canCreate={canCreate}/>
  </>);
}
