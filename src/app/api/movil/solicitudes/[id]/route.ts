import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { evaluateApplicationCustomer, type EvaluationQuote } from "@/modules/credit-evaluation/application-evaluation";
import { loadCustomerInternalHistory, loadTenantCreditPolicy } from "@/modules/credit-evaluation/service";
import { hasAdvisoryRecovery, parseMoneyToCents } from "@/modules/financing/calculator";
import { customerDocumentTypes, type CustomerDocumentType } from "@/modules/financing/customer-documents";
import { quoteDatesFromApproval } from "@/modules/financing/schedule-dates";
import { isoDateInTimeZone } from "@/lib/business-date";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

type Quote = EvaluationQuote & {
  applicant?: EvaluationQuote["applicant"] & { customerName?: string; phone?: string | null; address?: string | null };
  device?: { brand?: string; model?: string; condition?: string; imei?: string | null; serialNumber?: string | null };
  deviceCost?: string; baseInterest?: string; downPayment?: string; downPaymentPercent?: string; principal?: string; annualRatePercent?: string;
  totalCustomerPays?: string; installmentCount?: number; termMonths?: number; firstInstallmentDate?: string; finalDueDate?: string;
  proposedAdjustment?: string; recoveryMet?: boolean; paymentDistribution?: string;
  schedule?: { sequence: number; dueDate: string; amount: string; principal: string; interest: string; legalExpenses: string; proposedAdjustment: string }[];
};

const customerColumns = "id,full_name,identity_number,phone,address,home_location,work_address,employer,occupation,employment_type,employment_tenure_months,monthly_income,verified_monthly_income,other_verifiable_income,essential_monthly_expenses,existing_monthly_debts,verified_monthly_debts,dependents_count,housing_type,monthly_rent_expense,reference_name,reference_phone,reference_relationship,work_reference_name,work_reference_phone,income_verification_status,identity_verification_status,employment_verification_status,financial_data_consent";

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!validId(id)) return mobileJson({ error: "Solicitud no encontrada." }, 404);
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const tenantId = access.membership.tenant_id;

  const { data: application, error } = await access.supabase.from("credit_applications")
    .select("id,customer_id,branch_id,status,requested_amount,quote_snapshot,review_notes,created_at,created_by_name,device_id")
    .eq("id", id).eq("tenant_id", tenantId).maybeSingle();
  if (error) return mobileJson({ error: "No se pudo cargar la solicitud." }, 503);
  if (!application) return mobileJson({ error: "Solicitud no encontrada." }, 404);

  const savedQuote = (application.quote_snapshot ?? {}) as Quote;
  // Igual que la ficha web: al aprobar, el cronograma se reprograma desde la fecha de aprobación, así que la vista previa debe mostrar esas fechas.
  const isPreview = ["pending", "documents_requested"].includes(application.status);
  const quote: Quote = isPreview && savedQuote.schedule?.length && (savedQuote.frequency === "monthly" || savedQuote.frequency === "fortnightly")
    ? { ...savedQuote, ...quoteDatesFromApproval({ frequency: savedQuote.frequency, firstInstallmentDate: savedQuote.firstInstallmentDate ?? "", finalDueDate: savedQuote.finalDueDate ?? "", schedule: savedQuote.schedule, baseInterest: savedQuote.baseInterest, proposedAdjustment: savedQuote.proposedAdjustment, totalCustomerPays: savedQuote.totalCustomerPays }, isoDateInTimeZone(new Date())) }
    : savedQuote;
  const [{ data: customer }, history, policy, { data: events }, { data: documents }] = await Promise.all([
    access.supabase.from("customers").select(customerColumns).eq("id", application.customer_id).eq("tenant_id", tenantId).maybeSingle(),
    loadCustomerInternalHistory(access.supabase, tenantId, application.customer_id),
    loadTenantCreditPolicy(access.supabase, tenantId),
    access.supabase.from("credit_application_events").select("id,event_type,notes,created_at").eq("application_id", id).eq("tenant_id", tenantId).order("created_at", { ascending: true }),
    access.supabase.from("customer_documents").select("id,document_type,content_type,created_at").eq("tenant_id", tenantId).eq("application_id", id).order("created_at", { ascending: false }),
  ]);
  const result = customer ? evaluateApplicationCustomer(customer, quote, history, policy) : null;
  const { evaluation, comparison } = result ?? { evaluation: null, comparison: null };

  let needsChargeReview = false;
  try { needsChargeReview = parseMoneyToCents(quote.proposedAdjustment ?? "0.00") > 0n; } catch { /* se muestra como no revisable abajo */ }
  const recoveryOk = hasAdvisoryRecovery(quote.paymentDistribution) || quote.recoveryMet === true;
  const open = ["pending", "documents_requested"].includes(application.status);
  const branchOk = access.membership.role === "tenant_admin" || !access.membership.branch_id || access.membership.branch_id === application.branch_id;
  const canReview = open && branchOk;
  // Reglas que la web resuelve en pantallas que la app no tiene: se avisa en vez de dejar fallar.
  const webOnlyReason = !application.device_id ? "El equipo aún no está asociado al inventario. Apruébala desde la web."
    : !recoveryOk ? "La recuperación estimada no llega a la meta. Revísala y apruébala desde la web." : null;

  return mobileJson({
    id: application.id, status: application.status, createdAt: application.created_at, sellerName: application.created_by_name,
    reviewNotes: application.review_notes, canReview, needsChargeReview, webOnlyReason,
    customer: {
      name: quote.applicant?.customerName ?? customer?.full_name ?? "Cliente",
      identityNumber: customer?.identity_number ?? null, phone: customer?.phone ?? quote.applicant?.phone ?? null,
      address: customer?.address ?? quote.applicant?.address ?? null, workAddress: customer?.work_address ?? null,
      employer: customer?.employer ?? quote.applicant?.employer ?? null,
      monthlyIncome: customer?.monthly_income ?? quote.applicant?.monthlyIncome ?? null,
      reference: customer?.reference_name ? { name: customer.reference_name, phone: customer.reference_phone, relationship: customer.reference_relationship } : null,
    },
    device: { brand: quote.device?.brand ?? null, model: quote.device?.model ?? null, condition: quote.device?.condition ?? null, imei: quote.device?.imei ?? null, serialNumber: quote.device?.serialNumber ?? null },
    financing: {
      salePrice: quote.salePrice ?? null, downPayment: quote.downPayment ?? null, downPaymentPercent: quote.downPaymentPercent ?? null,
      principal: quote.principal ?? application.requested_amount, annualRatePercent: quote.annualRatePercent ?? null,
      installment: quote.fixedInstallment ?? null, frequency: quote.frequency ?? null, installmentCount: quote.installmentCount ?? null,
      termMonths: quote.termMonths ?? null, totalCustomerPays: quote.totalCustomerPays ?? null,
      firstInstallmentDate: quote.firstInstallmentDate ?? null, finalDueDate: quote.finalDueDate ?? null,
      proposedAdjustment: quote.proposedAdjustment ?? null,
    },
    evaluation: evaluation ? {
      status: evaluation.status, totalScore: evaluation.totalScore, riskLevel: evaluation.riskLevel, riskLabel: evaluation.riskLabel,
      monthlyPaymentCapacity: evaluation.monthlyPaymentCapacity, recommendedMaxSalePrice: evaluation.recommendedMaxSalePrice,
      recommendedDownPayment: evaluation.recommendedDownPayment, recommendedTermMonths: evaluation.recommendedTermMonths,
      missingFields: evaluation.missingFields, positiveDrivers: evaluation.positiveDrivers, negativeDrivers: evaluation.negativeDrivers,
      comparison: comparison ? {
        exceedsSalePriceLimit: comparison.exceedsSalePriceLimit, exceedsMonthlyCapacity: comparison.exceedsMonthlyCapacity,
        monthlyEquivalentInstallment: comparison.monthlyEquivalentInstallment, capacityUtilizationPercent: comparison.capacityUtilizationPercent,
        requiresManualReview: comparison.requiresManualReview, alerts: comparison.alerts, recommendationText: comparison.recommendationText,
      } : null,
    } : null,
    documents: (documents ?? []).map((doc) => ({
      id: doc.id, type: doc.document_type, label: customerDocumentTypes[doc.document_type as CustomerDocumentType] ?? "Documento",
      contentType: doc.content_type, createdAt: doc.created_at,
    })),
    events: (events ?? []).map((event) => ({ id: event.id, type: event.event_type, notes: event.notes, createdAt: event.created_at })),
  });
}
