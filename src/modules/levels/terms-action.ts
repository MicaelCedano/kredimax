"use server";

import { getTenantAccess } from "@/lib/security/tenant-access";
import { loadCustomerTerms } from "./data.server";
import type { LevelTerms } from "./terms";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Condiciones del nivel para la pantalla de nueva solicitud. `customerId` nulo = cliente nuevo (nivel inicial).
 * Es solo una ayuda visual: la base de datos vuelve a calcular y validar todo al guardar la solicitud.
 */
export async function fetchLevelTerms(customerId: string | null, salePrice: string): Promise<{ status: "ok"; terms: LevelTerms } | { status: "error" }> {
  const access = await getTenantAccess("financing.write");
  if (!access.ok) return { status: "error" };
  if (customerId !== null && !uuidPattern.test(customerId)) return { status: "error" };
  if (customerId) await access.supabase.rpc("evaluate_customer_level", { p_tenant_id: access.membership.tenant_id, p_customer_id: customerId });
  const terms = await loadCustomerTerms(access, customerId, salePrice);
  return terms ? { status: "ok", terms } : { status: "error" };
}
