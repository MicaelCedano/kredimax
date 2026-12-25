import { getMobileAccess, lastValidPage, mobileAccessError, mobileJson, pageCount, pageParam } from "@/lib/mobile/access.server";
import { sanitizeSearchTerm } from "@/lib/validation/search-term";
import { customerListEvaluation } from "@/modules/credit-evaluation/customer-evaluation";
import { loadTenantCreditPolicy } from "@/modules/credit-evaluation/service";
import { portfolioFilter, responsibleLabel, type PortfolioSeller } from "@/modules/customers/portfolio";

export const runtime = "nodejs";
const PAGE_SIZE = 50;

/** Lista de clientes: mismos filtros, orden y calificación que /clientes en la web. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "customers.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu rol no tiene permiso para consultar clientes.");
  const tenantId = access.membership.tenant_id;
  const params = new URL(request.url).searchParams;
  const requested = pageParam(params.get("pagina"));
  const search = sanitizeSearchTerm(params.get("q") ?? "");
  const seller = portfolioFilter(params.get("cartera") ?? undefined, access.membership.role === "sales" ? access.userId : "");

  const buildQuery = () => {
    let query = access.supabase.from("customers")
      .select("id,full_name,identity_number,phone,employer,monthly_income,verified_monthly_income,occupation,employment_type,employment_tenure_months,income_verification_status,identity_verification_status,created_by,created_by_name", { count: "exact" })
      .eq("tenant_id", tenantId);
    if (seller === "unassigned") query = query.is("created_by", null);
    else if (seller) query = query.eq("created_by", seller);
    if (search) query = query.or(`full_name.ilike.%${search}%,identity_number.ilike.%${search}%,phone.ilike.%${search}%,employer.ilike.%${search}%`);
    return query.order("created_at", { ascending: false }).order("id", { ascending: false });
  };
  const [{ result, page }, policy, sellers] = await Promise.all([
    lastValidPage(requested, PAGE_SIZE, (number) => buildQuery().range((number - 1) * PAGE_SIZE, number * PAGE_SIZE - 1), (response) => response.count),
    loadTenantCreditPolicy(access.supabase, tenantId),
    access.supabase.rpc("customer_portfolio_sellers", { p_tenant_id: tenantId }),
  ]);
  if (result.error || sellers.error) return mobileJson({ error: "No se pudieron cargar los clientes." }, 503);

  const rows = result.data ?? [];
  const ids = rows.map((row) => row.id);
  const [photos, evaluations] = ids.length ? await Promise.all([
    access.supabase.from("customer_photos").select("customer_id,updated_at").eq("tenant_id", tenantId).in("customer_id", ids),
    access.supabase.from("customer_credit_evaluations").select("customer_id,status,total_score,risk_level,recommended_max_sale_price,created_at")
      .eq("tenant_id", tenantId).in("customer_id", ids).order("created_at", { ascending: false }),
  ]) : [{ data: [] }, { data: [] }];
  const photo = new Map((photos.data ?? []).map((row) => [row.customer_id, row.updated_at as string]));
  const latest = new Map<string, NonNullable<typeof evaluations.data>[number]>();
  for (const row of evaluations.data ?? []) if (!latest.has(row.customer_id)) latest.set(row.customer_id, row);

  return mobileJson({
    count: result.count ?? 0,
    page,
    pages: pageCount(result.count, PAGE_SIZE),
    portfolio: seller,
    userId: access.userId,
    sellers: ((sellers.data ?? []) as PortfolioSeller[]).filter((item) => item.id !== access.userId).map(({ id, name }) => ({ id, name })),
    items: rows.map((row) => {
      const evaluation = customerListEvaluation(row, latest.get(row.id), policy);
      const complete = evaluation.status === "complete";
      return {
        id: row.id, name: row.full_name, identityNumber: row.identity_number, phone: row.phone, employer: row.employer,
        responsible: responsibleLabel(row.created_by, row.created_by_name), photoVersion: photo.get(row.id) ?? null,
        score: complete ? evaluation.totalScore : null, riskLevel: evaluation.riskLevel, riskLabel: evaluation.riskLabel,
        maxPrice: complete ? evaluation.maxPrice : null,
      };
    }),
  });
}
