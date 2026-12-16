import { redirect } from "next/navigation";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { DEFAULT_FINANCING_SETTINGS } from "@/modules/financing/calculator";
import { newFinancingTerms } from "@/modules/financing/term-policy";
import { QuickQuote } from "@/modules/financing/quick-quote";

export default async function QuickQuotePage() {
  const access = await getTenantAccess("financing.read");
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  const shell = (body: React.ReactNode) => <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px]">{body}</main></div>;
  if (!access.ok) return shell(<p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">Tu usuario necesita permiso para consultar financiamientos.</p>);

  const { data: row } = await access.supabase.from("financing_settings").select("down_payment_percent,annual_rate_percent,legal_expenses,allowed_terms,recovery_target_percent,recovery_enabled").eq("tenant_id", access.membership.tenant_id).maybeSingle();
  const settings = {
    downPaymentPercent: String(row?.down_payment_percent ?? DEFAULT_FINANCING_SETTINGS.downPaymentPercent),
    annualRatePercent: String(row?.annual_rate_percent ?? DEFAULT_FINANCING_SETTINGS.annualRatePercent),
    legalExpenses: String(row?.legal_expenses ?? DEFAULT_FINANCING_SETTINGS.legalExpenses),
    allowedTerms: newFinancingTerms(row?.allowed_terms ?? DEFAULT_FINANCING_SETTINGS.allowedTerms),
    recoveryTargetPercent: String(row?.recovery_target_percent ?? DEFAULT_FINANCING_SETTINGS.recoveryTargetPercent),
    recoveryEnabled: row?.recovery_enabled ?? DEFAULT_FINANCING_SETTINGS.recoveryEnabled,
  };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
  const canCreate = (await getTenantAccess("financing.write")).ok;
  return shell(<>
    <div className="mb-6 print:hidden"><p className="text-xs font-semibold uppercase tracking-[.14em] text-accent">Financiamiento</p><h1 className="mt-1 text-[26px] font-bold tracking-[-.6px] text-ink">Cotizador rápido</h1><p className="mt-1 text-sm text-muted">Escribe el precio y mira cuánto pagaría el cliente, sin llenar la solicitud.</p></div>
    <QuickQuote settings={settings} today={today} canCreate={canCreate}/>
  </>);
}
