import { z } from "zod";
import { getMobileAccess, mobileAccessError, mobileJson, pageParam } from "@/lib/mobile/access.server";
import { applicationColumns, returningCustomers, toApplicationItem, type ApplicationRow } from "@/lib/mobile/applications";

export const runtime = "nodejs";

const HISTORY_PAGE = 50;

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
  const page = pageParam(query.get("pagina"));

  let pendingQuery = access.supabase.from("credit_applications").select(applicationColumns, { count: "exact" })
    .eq("tenant_id", tenantId).in("status", ["pending", "documents_requested"]);
  if (seller) pendingQuery = pendingQuery.eq("created_by", seller);
  const pendingResult = pendingQuery.order("created_at", { ascending: false }).limit(100);
  if (!full) {
    const { data, error } = await pendingResult;
    if (error) return mobileJson({ error: "No se pudieron cargar las solicitudes." }, 503);
    return mobileJson({ items: (data ?? []).map((row) => toApplicationItem(row as ApplicationRow)) });
  }

  let historyQuery = access.supabase.from("credit_applications").select(applicationColumns, { count: "exact" })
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
  const returning = await returningCustomers(access.supabase, tenantId, (pending.data ?? []).map((row) => row.customer_id));
  return mobileJson({
    items: (pending.data ?? []).map((row) => toApplicationItem(row as ApplicationRow, returning)),
    pendingCount: pending.count ?? 0,
    history: (history.data ?? []).map((row) => toApplicationItem(row as ApplicationRow)),
    historyCount: history.count ?? 0,
    historyPage: page,
    historyPages: Math.max(1, Math.ceil((history.count ?? 0) / HISTORY_PAGE)),
    isAdmin,
    sellers: ((creators.data ?? []) as { id: string; name: string }[]).map(({ id, name }) => ({ id, name })),
  });
}
