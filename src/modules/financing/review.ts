import type { SupabaseClient } from "@supabase/supabase-js";
import { securityKeyState } from "@/modules/security-keys/catalog";
import { hasAdvisoryRecovery, parseMoneyToCents } from "@/modules/financing/calculator";

export type ReviewDecision = "approved" | "rejected" | "documents_requested";

export type ReviewInput = {
  applicationId: string;
  decision: ReviewDecision;
  notes: string;
  additionalChargeCategory: string;
  additionalChargeBasis: string;
  additionalChargeAttested: boolean;
};

export type ReviewOutcome =
  | "ok" | "not-found" | "review-invalid" | "review-note-required" | "additional-charge-approval-required"
  | "recovery-review-required" | "device-not-in-inventory" | "security-key-required" | "review-error";

/**
 * Reglas de la decisión sobre una solicitud. La usan la web (server action) y la app móvil,
 * así nunca se duplican las reglas. Los permisos reales los aplica la función SQL
 * `review_credit_application` con la sesión de quien decide.
 */
export async function reviewApplication(supabase: SupabaseClient, tenantId: string, input: ReviewInput): Promise<ReviewOutcome> {
  const { data: application } = await supabase.from("credit_applications")
    .select("id,tenant_id,quote_snapshot")
    .eq("id", input.applicationId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!application) return "not-found";
  const quote = application.quote_snapshot as { proposedAdjustment?: string; recoveryMet?: boolean; paymentDistribution?: string };
  let needsChargeReview = false;
  try { needsChargeReview = parseMoneyToCents(quote.proposedAdjustment ?? "0.00") > 0n; }
  catch { return "review-invalid"; }
  if (input.decision === "rejected" && !input.notes) return "review-note-required";
  if (input.decision === "documents_requested" && !input.notes) return "review-note-required";
  if (input.decision === "approved" && needsChargeReview && (!input.additionalChargeCategory || !input.additionalChargeBasis || !input.additionalChargeAttested)) return "additional-charge-approval-required";
  if (input.decision === "approved" && !hasAdvisoryRecovery(quote.paymentDistribution) && quote.recoveryMet !== true) return "recovery-review-required";

  const { error } = await supabase.rpc("review_credit_application", {
    p_application_id: input.applicationId,
    p_decision: input.decision,
    p_notes: input.notes || null,
    p_additional_charge_category: input.additionalChargeCategory || null,
    p_additional_charge_basis: input.additionalChargeBasis || null,
    p_additional_charge_attested: input.additionalChargeAttested,
  });
  if (error) return securityKeyState(error) ? "security-key-required" : error.message.includes("DEVICE_NOT_IN_INVENTORY") ? "device-not-in-inventory" : error.message.includes("ADDITIONAL_CHARGE") ? "additional-charge-approval-required" : "review-error";
  return "ok";
}
