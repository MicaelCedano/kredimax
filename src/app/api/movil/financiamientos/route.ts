import { isoDateInTimeZone } from "@/lib/business-date";
import { getMobileAccess, lastValidPage, mobileAccessError, mobileJson, pageCount, pageParam } from "@/lib/mobile/access.server";

export const runtime = "nodejs";
const PAGE_SIZE = 50;

/** Cartera de financiamientos, como /financiamientos en la web. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "financing.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu usuario necesita permiso para consultar financiamientos.");
  const { supabase } = access;
  const tenantId = access.membership.tenant_id;
  const { result: loans, page } = await lastValidPage(pageParam(new URL(request.url).searchParams.get("pagina")), PAGE_SIZE,
    (number) => supabase.from("loans").select("id,customer_id,device_id,contract_id,status,sale_price,principal,installment_count,created_at", { count: "exact" }).eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).range((number - 1) * PAGE_SIZE, number * PAGE_SIZE - 1),
    (response) => response.count);
  const rows = loans.data ?? [];
  const ids = (key: "customer_id" | "device_id" | "contract_id") => [...new Set(rows.map((row) => row[key]))];
  const [customers, devices, contracts] = rows.length ? await Promise.all([
    supabase.from("customers").select("id,full_name").eq("tenant_id", tenantId).in("id", ids("customer_id")),
    supabase.from("devices").select("id,brand,model,imei").eq("tenant_id", tenantId).in("id", ids("device_id")),
    supabase.from("credit_contracts").select("id,contract_number").eq("tenant_id", tenantId).in("id", ids("contract_id")),
  ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (loans.error || customers.error || devices.error || contracts.error) return mobileJson({ error: "No se pudo cargar la cartera de financiamientos." }, 503);
  const names = new Map((customers.data ?? []).map((row) => [row.id, row.full_name as string]));
  const gear = new Map((devices.data ?? []).map((row) => [row.id, `${row.brand} ${row.model} · ${row.imei}`]));
  const numbers = new Map((contracts.data ?? []).map((row) => [row.id, row.contract_number as string]));
  const today = isoDateInTimeZone(new Date());
  return mobileJson({
    count: loans.count ?? 0, page, pages: pageCount(loans.count, PAGE_SIZE),
    items: rows.map((row) => ({
      id: row.id, customerId: row.customer_id, customerName: names.get(row.customer_id) ?? "Cliente",
      contract: numbers.get(row.contract_id) ?? "—", device: gear.get(row.device_id) ?? "Equipo", status: row.status,
      salePrice: String(row.sale_price), principal: String(row.principal), installmentCount: row.installment_count, today: isoDateInTimeZone(new Date(row.created_at)) === today,
    })),
  });
}
