import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_FINANCING_SETTINGS, type FinancingSettings } from "@/modules/financing/calculator";
import { newFinancingTerms } from "@/modules/financing/term-policy";

/** Condiciones configuradas por la empresa, con los valores por defecto donde falten. */
export async function loadQuoteSettings(supabase: SupabaseClient, tenantId: string): Promise<FinancingSettings> {
  const { data: row } = await supabase.from("financing_settings").select("down_payment_percent,annual_rate_percent,legal_expenses,allowed_terms,recovery_target_percent,recovery_enabled").eq("tenant_id", tenantId).maybeSingle();
  return {
    downPaymentPercent: String(row?.down_payment_percent ?? DEFAULT_FINANCING_SETTINGS.downPaymentPercent),
    annualRatePercent: String(row?.annual_rate_percent ?? DEFAULT_FINANCING_SETTINGS.annualRatePercent),
    legalExpenses: String(row?.legal_expenses ?? DEFAULT_FINANCING_SETTINGS.legalExpenses),
    allowedTerms: newFinancingTerms(row?.allowed_terms ?? DEFAULT_FINANCING_SETTINGS.allowedTerms),
    recoveryTargetPercent: String(row?.recovery_target_percent ?? DEFAULT_FINANCING_SETTINGS.recoveryTargetPercent),
    recoveryEnabled: row?.recovery_enabled ?? DEFAULT_FINANCING_SETTINGS.recoveryEnabled,
  };
}
