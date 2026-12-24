import { z } from "zod";
import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";

export const runtime = "nodejs";

const HISTORY_PAGE = 50;
const columns = "id,status,created_at,created_by_name,quote_snapshot,requested_amount";

type Quote = {
  applicant?: { customerName?: string };
  device?: { brand?: string; model?: string };
  salePrice?: string; fixedInstallment?: string; frequency?: string; installmentCount?: number; termMonths?: number;
  schedule?: { amount: string }[]; adjustmentRequiresApproval?: boolean;
};
type Row = { id: string; status: string; created_at: string; created_by_name: string | null; quote_snapshot: unknown; requested_amount: string | null };

function toItem(row: Row) {
  const quote = (row.quote_snapshot ?? {}) as Quote;
  const schedule = quote.schedule ?? [];
  return {
    id: row.id,
    status: row.status,
    createdAt: row.created_at,
    sellerName: row.created_by_name,
    customerName: quote.applicant?.customerName ?? "Cliente",
    device: [quote.device?.brand, quote.device?.model].filter(Boolean).join(" ") || "Equipo",
    salePrice: quote.salePrice ?? row.requested_amount,
    installment: quote.fixedInstallment ?? null,
    frequency: quote.frequency ?? null,
    installmentCount: quote.installmentCount ?? null,
    variableInstallments: schedule.some((entry) => entry.amount !== schedule[0].amount),
    adjustmentRequiresApproval: Boolean(quote.adjustmentRequiresApproval),
  };
}

/**
 * Sin parámetros: solo las pendientes (lo usan los avisos en segundo plano y las versiones anteriores de la app).
 * Con ?vista=completa: además las evaluadas (paginadas), los totales y el filtro por vendedor, como /solicitudes en la web.
 */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const tenantId = access.membership.tenant_id;
  const query = new URL(request.url).searchParams;
  const full = query.get("vista") === "completa";
  const isAdmin = access.membership.role === "tenant_admin";
  const seller = full && isAdmin ? query.get("vendedor") ?? "" : "";
  if (seller && !z.uuid().safeParse(seller).success) return mobileJson({ error: "Vendedor no válido." }, 400);
  const page = Math.max(1, Math.min(100_000, Number.parseInt(query.get("pagina") ?? "1", 10) || 1));

  let pendingQuery = access.supabase.from("credit_applications").select(columns, { count: "exact" })
    .eq("tenant_id", tenantId).in("status", ["pending", "documents_requested"]);
  if (seller) pendingQuery = pendingQuery.eq("created_by", seller);
  const pendingResult = pendingQuery.order("created_at", { ascending: false }).limit(100);
  if (!full) {
    const { data, error } = await pendingResult;
    if (error) return mobileJson({ error: "No se pudieron cargar las solicitudes." }, 503);
    return mobileJson({ items: (data ?? []).map((row) => toItem(row as Row)) });
  }

  let historyQuery = access.supabase.from("credit_applications").select(columns, { count: "exact" })
    .eq("tenant_id", tenantId).in("status", ["approved", "rejected"]);
  // Igual que la web: quien no es administrador solo ve en el historial lo que registró.
  if (!isAdmin) historyQuery = historyQuery.eq("created_by", access.userId);
  else if (seller) historyQuery = historyQuery.eq("created_by", seller);
  const [pending, history, creators] = await Promise.all([
    pendingResult,
    historyQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * HISTORY_PAGE, page * HISTORY_PAGE - 1),
    isAdmin ? access.supabase.rpc("application_creator_directory", { p_tenant_id: tenantId }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (pending.error || history.error || creators.error) return mobileJson({ error: "No se pudieron cargar las solicitudes." }, 503);
  return mobileJson({
    items: (pending.data ?? []).map((row) => toItem(row as Row)),
    pendingCount: pending.count ?? 0,
    history: (history.data ?? []).map((row) => toItem(row as Row)),
    historyCount: history.count ?? 0,
    historyPage: page,
    historyPages: Math.max(1, Math.ceil((history.count ?? 0) / HISTORY_PAGE)),
    isAdmin,
    sellers: ((creators.data ?? []) as { id: string; name: string }[]).map(({ id, name }) => ({ id, name })),
  });
}
