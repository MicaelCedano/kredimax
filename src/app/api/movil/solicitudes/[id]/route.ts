import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { returningCustomers } from "@/lib/mobile/applications";
import { evaluateApplicationCustomer, type EvaluationQuote } from "@/modules/credit-evaluation/application-evaluation";
import { loadCustomerInternalHistory, loadTenantCreditPolicy } from "@/modules/credit-evaluation/service";
import { hasAdvisoryRecovery, parseMoneyToCents } from "@/modules/financing/calculator";
import { applicationIncomeSources, businessDocumentRequirements } from "@/modules/financing/application-income";
import { applicationDriveFileId } from "@/modules/financing/application-documents";
import { customerDocumentTypes, type CustomerDocumentType } from "@/modules/financing/customer-documents";
import { quoteDatesFromApproval } from "@/modules/financing/schedule-dates";
import { isoDateInTimeZone } from "@/lib/business-date";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

type Quote = EvaluationQuote & {
  applicant?: EvaluationQuote["applicant"] & { customerName?: string; phone?: string | null; address?: string | null; identityNumber?: string | null; reference?: { name?: string; phone?: string; relationship?: string | null; identityNumber?: string | null } | null };
  device?: { inventoryBranch?: string; brand?: string; model?: string; condition?: string; imei?: string | null; serialNumber?: string | null };
  deviceCost?: string; baseInterest?: string; downPayment?: string; downPaymentPercent?: string; principal?: string; annualRatePercent?: string;
  totalCustomerPays?: string; installmentCount?: number; termMonths?: number; firstInstallmentDate?: string; finalDueDate?: string;
  proposedAdjustment?: string; recoveryMet?: boolean; paymentDistribution?: string;
  recoveryEnabled?: boolean; recoveryAtSixMonths?: string; recoveryAtHalf?: string; recoveryTarget?: string;
  legalExpenses?: string; installmentRounding?: string; adjustmentRequiresApproval?: boolean;
  schedule?: { sequence: number; dueDate: string; amount: string; principal: string; interest: string; legalExpenses: string; proposedAdjustment: string }[];
};

const customerColumns = "id,full_name,identity_number,phone,address,social_media,home_location,work_address,employer,occupation,employment_type,employment_tenure_months,monthly_income,verified_monthly_income,other_verifiable_income,essential_monthly_expenses,existing_monthly_debts,verified_monthly_debts,dependents_count,housing_type,monthly_rent_expense,reference_name,reference_phone,reference_relationship,reference_identity_number,work_reference_name,work_reference_phone,income_verification_status,identity_verification_status,employment_verification_status,financial_data_consent";

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!validId(id)) return mobileJson({ error: "Solicitud no encontrada." }, 404);
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const tenantId = access.membership.tenant_id;

  const { data: application, error } = await access.supabase.from("credit_applications")
    .select("id,customer_id,branch_id,status,requested_amount,quote_snapshot,review_notes,additional_charge_category,additional_charge_basis,document_consent_at,created_at,created_by_name,device_id")
    .eq("id", id).eq("tenant_id", tenantId).maybeSingle();
  if (error) return mobileJson({ error: "No se pudo cargar la solicitud." }, 503);
  if (!application) return mobileJson({ error: "Solicitud no encontrada." }, 404);

  const { data: events } = await access.supabase.from("credit_application_events").select("id,event_type,from_status,to_status,notes,metadata,created_at").eq("application_id", id).eq("tenant_id", tenantId).order("created_at", { ascending: true });
  // Como la ficha web: una solicitud aprobada muestra las condiciones del contrato, no la cotización original.
  const loanId = [...(events ?? [])].reverse().map((event) => event.to_status === "approved" ? (event.metadata as { loanId?: unknown } | null)?.loanId : null).find((value) => typeof value === "string");
  const { data: loan } = loanId ? await access.supabase.from("loans").select("status,contract_id,delivered_at").eq("id", loanId).eq("tenant_id", tenantId).maybeSingle() : { data: null };
  const { data: contract } = loan?.contract_id ? await access.supabase.from("credit_contracts").select("terms").eq("id", loan.contract_id).eq("tenant_id", tenantId).maybeSingle() : { data: null };

  const savedQuote = (contract?.terms ?? application.quote_snapshot ?? {}) as Quote;
  // Igual que la ficha web: al aprobar, el cronograma se reprograma desde la fecha de aprobación, así que la vista previa debe mostrar esas fechas.
  const isPreview = ["pending", "documents_requested"].includes(application.status);
  const quote: Quote = isPreview && savedQuote.schedule?.length && (savedQuote.frequency === "monthly" || savedQuote.frequency === "fortnightly")
    ? { ...savedQuote, ...quoteDatesFromApproval({ frequency: savedQuote.frequency, firstInstallmentDate: savedQuote.firstInstallmentDate ?? "", finalDueDate: savedQuote.finalDueDate ?? "", schedule: savedQuote.schedule, baseInterest: savedQuote.baseInterest, proposedAdjustment: savedQuote.proposedAdjustment, totalCustomerPays: savedQuote.totalCustomerPays }, isoDateInTimeZone(new Date())) }
    : savedQuote;
  const [{ data: customer }, history, policy, { data: documents }, returning] = await Promise.all([
    access.supabase.from("customers").select(customerColumns).eq("id", application.customer_id).eq("tenant_id", tenantId).maybeSingle(),
    loadCustomerInternalHistory(access.supabase, tenantId, application.customer_id),
    loadTenantCreditPolicy(access.supabase, tenantId),
    access.supabase.from("customer_documents").select("id,document_type,content_type,created_at").eq("tenant_id", tenantId).eq("application_id", id).order("created_at", { ascending: false }),
    returningCustomers(access.supabase, tenantId, [application.customer_id]),
  ]);
  const result = customer ? evaluateApplicationCustomer(customer, quote, history, policy) : null;
  const { evaluation, comparison } = result ?? { evaluation: null, comparison: null };

  let needsChargeReview = false;
  try { needsChargeReview = parseMoneyToCents(quote.proposedAdjustment ?? "0.00") > 0n; } catch { /* se muestra como no revisable abajo */ }
  const recoveryOk = hasAdvisoryRecovery(quote.paymentDistribution) || quote.recoveryMet === true;
  const open = ["pending", "documents_requested"].includes(application.status);
  const branchOk = access.membership.role === "tenant_admin" || !access.membership.branch_id || access.membership.branch_id === application.branch_id;
  const canReview = open && branchOk;
  // Reglas que impiden aprobar (también en la web): se avisa antes en vez de dejar fallar.
  const webOnlyReason = !application.device_id ? "No se puede aprobar todavía: el equipo no está en el inventario. Regístralo desde la web."
    : !recoveryOk ? "No se puede aprobar: la recuperación estimada no llega a la meta configurada." : null;

  const applicant = (application.quote_snapshot as { applicant?: { incomeSource?: string; businessDocumentsReceived?: string[] } } | null)?.applicant;
  const incomeSource = applicationIncomeSources.find(({ value }) => value === applicant?.incomeSource);
  const received = Array.isArray(applicant?.businessDocumentsReceived) ? applicant.businessDocumentsReceived : [];
  const reference = quote.applicant?.reference;
  const refIdentity = reference?.identityNumber || customer?.reference_identity_number;
  const referenceText = [reference?.relationship || customer?.reference_relationship, reference?.name || customer?.reference_name, reference?.phone || customer?.reference_phone, refIdentity ? `Cédula: ${refIdentity}` : null].filter(Boolean).join(" · ") || null;

  return mobileJson({
    id: application.id, status: application.status, createdAt: application.created_at, sellerName: application.created_by_name,
    reviewNotes: application.review_notes, canReview, needsChargeReview, webOnlyReason,
    customer: {
      id: application.customer_id, isNew: returning ? !returning.has(application.customer_id) : false,
      name: quote.applicant?.customerName ?? customer?.full_name ?? "Cliente",
      identityNumber: quote.applicant?.identityNumber || customer?.identity_number || null, socialMedia: customer?.social_media ?? null,
      homeLocation: customer?.home_location ?? null, referenceText, phone: quote.applicant?.phone || customer?.phone || null,
      address: quote.applicant?.address || customer?.address || null, workAddress: customer?.work_address ?? null,
      employer: quote.applicant?.employer || customer?.employer || null,
      monthlyIncome: quote.applicant?.monthlyIncome || (customer?.monthly_income ?? null),
      reference: customer?.reference_name ? { name: customer.reference_name, phone: customer.reference_phone, relationship: customer.reference_relationship } : null,
    },
    device: { brand: quote.device?.brand ?? null, model: quote.device?.model ?? null, condition: quote.device?.condition ?? null, imei: quote.device?.imei ?? null, serialNumber: quote.device?.serialNumber ?? null, inventoryBranch: quote.device?.inventoryBranch ?? null },
    income: incomeSource ? {
      label: incomeSource.label,
      documents: incomeSource.value === "business_owner" ? businessDocumentRequirements.map(({ field, label }) => ({
        label, field: applicationDriveFileId(application.quote_snapshot, field) ? field : null,
        state: applicationDriveFileId(application.quote_snapshot, field) ? "Ver archivo" : received.includes(field) ? "Recepción confirmada" : "Sin adjunto",
      })) : [],
    } : null,
    documentConsentAt: application.document_consent_at,
    additionalCharge: application.additional_charge_category ? [application.additional_charge_category, application.additional_charge_basis].filter(Boolean).join(" · ") : null,
    loan: loan ? { status: loan.status, deliveredAt: loan.delivered_at } : null,
    overdueInstallments: history.overdueInstallmentsCount,
    financing: {
      salePrice: quote.salePrice ?? null, downPayment: quote.downPayment ?? null, downPaymentPercent: quote.downPaymentPercent ?? null,
      principal: quote.principal ?? application.requested_amount, annualRatePercent: quote.annualRatePercent ?? null,
      installment: quote.fixedInstallment ?? null, frequency: quote.frequency ?? null, installmentCount: quote.installmentCount ?? null,
      termMonths: quote.termMonths ?? null, totalCustomerPays: quote.totalCustomerPays ?? null,
      firstInstallmentDate: quote.firstInstallmentDate ?? null, finalDueDate: quote.finalDueDate ?? null,
      proposedAdjustment: quote.proposedAdjustment ?? null,
      baseInterest: quote.baseInterest ?? null, legalExpenses: quote.legalExpenses ?? null, roundedUp: quote.installmentRounding === "up_50",
      adjustmentRequired: quote.adjustmentRequiresApproval ?? needsChargeReview,
      isPreview, contractMissing: application.status === "approved" && !contract,
      schedule: quote.schedule ?? [],
      recovery: {
        level: hasAdvisoryRecovery(quote.paymentDistribution), balanced: quote.paymentDistribution === "balanced_20_v1",
        enabled: Boolean(quote.recoveryEnabled), met: Boolean(quote.recoveryMet), target: quote.recoveryTarget ?? "0",
        amount: (hasAdvisoryRecovery(quote.paymentDistribution) ? quote.recoveryAtSixMonths : quote.recoveryAtHalf) ?? "0",
      },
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
    events: (events ?? []).map((event) => ({ id: event.id, type: event.event_type, fromStatus: event.from_status, toStatus: event.to_status, notes: event.notes, createdAt: event.created_at })),
  });
}
