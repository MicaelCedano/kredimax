"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { securityKeyState } from "@/modules/security-keys/catalog";
import { parseMoneyToCents } from "@/modules/financing/calculator";
import { computeAndPersistCustomerEvaluation } from "@/modules/credit-evaluation/service";
import { isOutsideHours } from "@/modules/cash/hours";
import { PaymentEvidenceError, readPaymentEvidence } from "@/modules/payments/evidence";
import { paidOnErrorState, parsePaidOn } from "@/modules/payments/paid-on";
import { isoDateInTimeZone } from "@/lib/business-date";

const schema = z.object({
  loanId: z.string().uuid(),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/),
  idempotencyKey: z.string().uuid(),
  paymentMethod: z.enum(["cash", "bank_transfer", "card", "other"]),
  reference: z.string().trim().max(120),
  capitalAmount: z.string().trim().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/).optional().or(z.literal("")),
});

export type PaymentActionState = { state: string } | null;

export async function recordLoanPayment(_previousState: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const access = await getTenantAccess("payments.record");
  if (!access.ok) {
    if (access.reason === "unauthenticated") redirect("/login");
    return { state: "forbidden" };
  }
  const parsed = schema.safeParse({
    loanId: String(formData.get("loanId") ?? ""),
    amount: String(formData.get("amount") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
    paymentMethod: String(formData.get("paymentMethod") ?? ""),
    reference: String(formData.get("reference") ?? ""),
    capitalAmount: String(formData.get("capitalAmount") ?? ""),
  });
  if (!parsed.success) return { state: "invalid" };
  let validAmount = false;
  try {
    const cents = parseMoneyToCents(parsed.data.amount);
    validAmount = cents > 0n && cents <= 99_999_999_900n;
  } catch { validAmount = false; }
  if (!validAmount) return { state: "invalid" };
  const settle = formData.get("settle") === "1";
  const capitalCents = parsed.data.capitalAmount ? parseMoneyToCents(parsed.data.capitalAmount) : 0n;
  const withCapital = capitalCents > 0n;
  // Saldar la deuda completa y abonar a capital se calculan con el día de hoy: no admiten una fecha anterior.
  const paidOnResult = parsePaidOn(String(formData.get("paidOn") ?? "").trim(), isoDateInTimeZone(new Date()));
  if (!paidOnResult.ok) return { state: paidOnResult.state };
  const { paidOn } = paidOnResult;
  if (paidOn && settle) return { state: "invalid" };
  if (paidOn && withCapital) return { state: "paid-on-capital" };
  // Un reintento con la misma llave (respuesta perdida) debe llegar a la RPC idempotente, no fallar por el saldo ya en cero.
  const { data: existingPayment } = settle
    ? await access.supabase.from("payments").select("id").eq("tenant_id", access.membership.tenant_id).eq("idempotency_key", parsed.data.idempotencyKey).maybeSingle()
    : { data: null };
  if (settle && !existingPayment) {
    // Saldar deuda completa: el total mostrado debe seguir siendo el saldo real (la mora sube cada día).
    const tenantId = access.membership.tenant_id;
    await access.supabase.rpc("refresh_late_fees", { p_tenant_id: tenantId });
    const [{ data: installments, error: installmentError }, { data: fees, error: feeError }] = await Promise.all([
      access.supabase.from("installments").select("amount_due,amount_paid").eq("tenant_id", tenantId).eq("loan_id", parsed.data.loanId).neq("status", "waived"),
      access.supabase.from("late_fees").select("amount,amount_paid,waived_amount").eq("tenant_id", tenantId).eq("loan_id", parsed.data.loanId).eq("status", "open"),
    ]);
    if (installmentError || feeError) return { state: "save-error" };
    let owed = 0n;
    for (const row of installments ?? []) owed += parseMoneyToCents(String(row.amount_due)) - parseMoneyToCents(String(row.amount_paid));
    for (const row of fees ?? []) owed += parseMoneyToCents(String(row.amount)) - parseMoneyToCents(String(row.amount_paid)) - parseMoneyToCents(String(row.waived_amount));
    if (owed !== parseMoneyToCents(parsed.data.amount)) return { state: "balance-changed" };
  }
  let evidence;
  try { evidence = await readPaymentEvidence(formData, parsed.data.paymentMethod); }
  catch (error) { return { state: error instanceof PaymentEvidenceError ? error.code : "evidence-invalid" }; }
  if (settle && !existingPayment) {
    // Para la base es un pago normal por el total: la llave se exige aquí, con todo lo demás ya validado.
    const { error: keyError } = await access.supabase.rpc("authorize_sensitive_action", { p_tenant_id: access.membership.tenant_id, p_action: "payments.settle" });
    if (keyError) return { state: securityKeyState(keyError) ?? "save-error" };
  }
  const paymentArgs = {
    p_loan_id: parsed.data.loanId,
    p_amount: parsed.data.amount,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_payment_method: parsed.data.paymentMethod,
    p_reference: parsed.data.reference || null,
    p_evidence_image: evidence.image,
    p_signed_receipt_attested: evidence.signedReceiptAttested,
  };
  const { data: paymentId, error } = withCapital
    ? await access.supabase.rpc("record_loan_payment_with_capital", { ...paymentArgs, p_capital: parsed.data.capitalAmount })
    : await access.supabase.rpc("record_loan_payment_with_evidence", paidOn ? { ...paymentArgs, p_paid_on: paidOn } : paymentArgs);
  if (error) {
    const capitalErrors: [string, string][] = [
      ["CAPITAL_ONLY_ON_PAYDAY", "capital-day"], ["CAPITAL_REQUIRES_CURRENT_PAID", "capital-current"], ["CAPITAL_TOO_LARGE", "capital-large"],
      ["CAPITAL_TOO_SMALL", "capital-small"], ["CAPITAL_NO_REMAINING_INSTALLMENTS", "capital-none"],
    ];
    const capitalState = capitalErrors.find(([code]) => error.message.includes(code))?.[1];
    const state = capitalState ?? paidOnErrorState(error.message) ?? securityKeyState(error) ?? (isOutsideHours(error) ? "outside-hours" : error.message.includes("EXCEEDS_BALANCE") ? (paidOn ? "paid-on-balance" : "exceeds-balance") : error.message.includes("IDEMPOTENCY_EVIDENCE_CONFLICT") ? "evidence-conflict" : "save-error");
    return { state };
  }

  try {
    const { data: loan } = await access.supabase
      .from("loans")
      .select("customer_id")
      .eq("tenant_id", access.membership.tenant_id)
      .eq("id", parsed.data.loanId)
      .maybeSingle();
    if (loan?.customer_id) {
      await computeAndPersistCustomerEvaluation({
        supabase: access.supabase,
        tenantId: access.membership.tenant_id,
        customerId: loan.customer_id,
        userId: access.userId,
        triggerEvent: "payment_recorded",
      });
      revalidatePath(`/clientes/${loan.customer_id}`);
    }
  } catch {
    // Keep payment confirmation resilient if optional evaluation refresh fails.
  }

  revalidatePath("/cobros");
  revalidatePath("/mdm");
  revalidatePath("/recibos");
  revalidatePath("/cajas");
  revalidatePath("/reportes");
  revalidatePath("/financiamientos");
  redirect(typeof paymentId === "string" ? `/recibos/${paymentId}` : "/cobros?estado=registrado");
}

const reversalSchema = z.object({ paymentId: z.string().uuid(), reason: z.string().trim().min(5).max(500) });

export async function reverseLoanPayment(_previousState: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const access = await getTenantAccess("payments.reverse");
  if (!access.ok) {
    if (access.reason === "unauthenticated") redirect("/login");
    return { state: "forbidden" };
  }
  const parsed = reversalSchema.safeParse({ paymentId: String(formData.get("paymentId") ?? ""), reason: String(formData.get("reason") ?? "") });
  if (!parsed.success) return { state: "reversal-invalid" };
  const { error } = await access.supabase.rpc("reverse_loan_payment", { p_payment_id: parsed.data.paymentId, p_reason: parsed.data.reason });
  if (error) return { state: securityKeyState(error) ?? (isOutsideHours(error) ? "outside-hours" : error.message.includes("FORBIDDEN") ? "forbidden" : "reversal-error") };

  try {
    const { data: payment } = await access.supabase
      .from("payments")
      .select("loan_id")
      .eq("tenant_id", access.membership.tenant_id)
      .eq("id", parsed.data.paymentId)
      .maybeSingle();
    if (payment?.loan_id) {
      const { data: loan } = await access.supabase
        .from("loans")
        .select("customer_id")
        .eq("tenant_id", access.membership.tenant_id)
        .eq("id", payment.loan_id)
        .maybeSingle();
      if (loan?.customer_id) {
        await computeAndPersistCustomerEvaluation({
          supabase: access.supabase,
          tenantId: access.membership.tenant_id,
          customerId: loan.customer_id,
          userId: access.userId,
          triggerEvent: "payment_reversed",
        });
        revalidatePath(`/clientes/${loan.customer_id}`);
      }
    }
  } catch {
    // Keep payment reversal resilient if optional evaluation refresh fails.
  }

  for (const path of ["/cobros", "/recibos", "/cajas", "/reportes", "/financiamientos", "/auditoria", "/mdm"]) revalidatePath(path);
  redirect("/cobros?estado=revertido");
}

const waiveSchema = z.object({ lateFeeId: z.string().uuid(), reason: z.string().trim().min(5).max(500) });

export async function waiveLateFee(_previousState: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok) {
    if (access.reason === "unauthenticated") redirect("/login");
    return { state: "forbidden" };
  }
  const parsed = waiveSchema.safeParse({ lateFeeId: String(formData.get("lateFeeId") ?? ""), reason: String(formData.get("reason") ?? "") });
  if (!parsed.success) return { state: "waive-invalid" };
  const { error } = await access.supabase.rpc("waive_late_fee", { p_late_fee_id: parsed.data.lateFeeId, p_reason: parsed.data.reason });
  if (error) return { state: securityKeyState(error) ?? (error.message.includes("FORBIDDEN") ? "forbidden" : error.message.includes("NOT_OPEN") ? "waive-closed" : "waive-error") };
  revalidatePath("/cobros");
  revalidatePath("/financiamientos");
  revalidatePath("/auditoria");
  redirect("/cobros?estado=mora-perdonada");
}
