import type { SupabaseClient } from "@supabase/supabase-js";
import type { CashAccess } from "./hours";

/** Solo para avisar en pantalla: quien bloquea de verdad es la base (trigger cash_hours_payment). */
export async function getCashAccess(supabase: SupabaseClient, tenantId: string): Promise<CashAccess> {
  const { data, error } = await supabase.rpc("cash_access_status", { p_tenant_id: tenantId });
  return error || !data ? { limited: false, open: true } : data as CashAccess;
}
