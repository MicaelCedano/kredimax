import { getMobileAccess, lastValidPage, mobileAccessError, mobileJson, pageCount, pageParam } from "@/lib/mobile/access.server";
import { collectionStatusLabels } from "@/modules/customers/collection-status";
import { portfolioFilter, responsibleLabel, type PortfolioSeller } from "@/modules/customers/portfolio";
import { promiseLabels } from "@/modules/customers/promise-labels";

export const runtime = "nodejs";
const PAGE_SIZE = 25;
type Account = {
  id: string; name: string; identity: string | null; phone: string | null; sellerId: string | null; sellerName: string | null; photoUpdatedAt: string | null; status: string;
  balance: string; overdueBalance: string; pendingInstallments: number; overdueInstallments: number; overdueDays: number; nextDueDate: string | null;
  promiseStatus?: string | null; promiseAmount?: string | null; promiseDate?: string | null; followUpDate?: string | null;
};

/** «Estado de cobro por cliente» de la web, con la misma función SQL. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "payments.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu rol no tiene permiso para consultar cobros.");
  const tenantId = access.membership.tenant_id;
  const params = new URL(request.url).searchParams;
  const requested = pageParam(params.get("pagina"));
  const rawStatus = params.get("estado") ?? "";
  const status = Object.hasOwn(collectionStatusLabels, rawStatus) ? rawStatus : "";
  const [{ result: response, page }, sellers] = await Promise.all([
    lastValidPage(requested, PAGE_SIZE, (number) => access.supabase.rpc("customer_collection_page", {
      p_tenant_id: tenantId, p_search: (params.get("q") ?? "").trim().slice(0, 100), p_status: status, p_branch_id: null, p_from: null, p_to: null,
      p_page: number, p_page_size: PAGE_SIZE, p_seller: portfolioFilter(params.get("cartera") ?? undefined),
    }), (answer) => (answer.data as { count: number } | null)?.count),
    access.supabase.rpc("customer_portfolio_sellers", { p_tenant_id: tenantId }),
  ]);
  const result = response.data as { count: number; counts: Record<string, number>; rows: Account[] } | null;
  if (response.error || sellers.error || !result) return mobileJson({ error: "No se pudo consultar el estado de los clientes." }, 503);
  return mobileJson({
    count: result.count, page, pages: pageCount(result.count, PAGE_SIZE), userId: access.userId,
    sellers: ((sellers.data ?? []) as PortfolioSeller[]).filter((item) => item.id !== access.userId).map(({ id, name }) => ({ id, name })),
    statuses: Object.entries(collectionStatusLabels).map(([value, label]) => ({ value, label, count: result.counts[value || "all"] ?? 0 })),
    items: result.rows.map((row) => ({
      id: row.id, name: row.name, identity: row.identity, phone: row.phone, responsible: responsibleLabel(row.sellerId, row.sellerName), photoVersion: row.photoUpdatedAt,
      status: row.status, statusLabel: collectionStatusLabels[row.status] ?? row.status, balance: row.balance, overdueBalance: row.overdueBalance,
      pendingInstallments: row.pendingInstallments, overdueInstallments: row.overdueInstallments, overdueDays: row.overdueDays, nextDueDate: row.nextDueDate,
      promise: row.promiseStatus && row.promiseDate && row.promiseAmount ? { status: row.promiseStatus, label: promiseLabels[row.promiseStatus] ?? row.promiseStatus, amount: row.promiseAmount, date: row.promiseDate } : null,
      followUpDate: row.followUpDate ?? null,
    })),
  });
}
