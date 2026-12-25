import { z } from "zod";
import { centsToDecimal, decimalToCents } from "@/lib/format-money";
import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { resolveTenantAccess } from "@/lib/security/tenant-access";
import { evaluateCustomerFile, resolveCustomerFile } from "@/modules/credit-evaluation/customer-evaluation";
import { loadCustomerInternalHistory, loadTenantCreditPolicy } from "@/modules/credit-evaluation/service";
import { responsibleLabel } from "@/modules/customers/portfolio";
import { promiseLabels } from "@/modules/customers/promise-labels";
import { loadCustomerLevelProfile } from "@/modules/levels/data.server";

export const runtime = "nodejs";
const columns = "id,full_name,identity_number,phone,email,address,social_media,home_location,sector,home_reference,work_address,employer,monthly_income,reference_name,reference_phone,reference_identity_number,occupation,employment_type,employment_tenure_months,verified_monthly_income,other_verifiable_income,essential_monthly_expenses,existing_monthly_debts,verified_monthly_debts,dependents_count,housing_type,monthly_rent_expense,work_reference_name,work_reference_phone,income_verification_status,identity_verification_status,employment_verification_status,financial_data_consent,created_at,created_by,created_by_name";
const activityKinds: Record<string, string> = { call: "Llamada", whatsapp: "WhatsApp", visit: "Visita", note: "Nota" };

/** Ficha del cliente para consulta: los mismos datos y cálculos que /clientes/[id] en la web. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return mobileJson({ error: "Cliente no encontrado." }, 404);
  const access = await getMobileAccess(request, "customers.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu rol no tiene permiso para consultar clientes.");
  const { supabase } = access;
  const tenantId = access.membership.tenant_id;

  const { data: customer, error } = await supabase.from("customers").select(columns).eq("id", id).eq("tenant_id", tenantId).maybeSingle();
  if (error) return mobileJson({ error: "No se pudo cargar el cliente." }, 503);
  if (!customer) return mobileJson({ error: "Cliente no encontrado." }, 404);

  const [applications, saved, policy, history, photo, level, payments] = await Promise.all([
    supabase.from("credit_applications").select("quote_snapshot,created_at").eq("customer_id", id).eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(5),
    supabase.from("customer_credit_evaluations").select("created_at").eq("customer_id", id).eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    loadTenantCreditPolicy(supabase, tenantId),
    loadCustomerInternalHistory(supabase, tenantId, id),
    supabase.from("customer_photos").select("updated_at").eq("tenant_id", tenantId).eq("customer_id", id).maybeSingle(),
    // Un fallo del programa de niveles nunca impide ver el expediente.
    loadCustomerLevelProfile(access, id).catch(() => null),
    resolveTenantAccess(supabase, access.userId, tenantId, "payments.read"),
  ]);
  const file = resolveCustomerFile(customer, applications.data);
  const evaluation = evaluateCustomerFile(customer, file, history, policy);

  let collections = null;
  if (payments.ok) {
    const [promises, activities, account, lateFees] = await Promise.all([
      supabase.from("payment_promise_status").select("id,amount,paid_amount,promised_date,note,status,created_by_name,created_at").eq("tenant_id", tenantId).eq("customer_id", id).order("created_at", { ascending: false }).limit(20),
      supabase.from("collection_activities").select("id,kind,note,follow_up_date,closed_at,created_by_name,created_at").eq("tenant_id", tenantId).eq("customer_id", id).order("created_at", { ascending: false }).limit(20),
      supabase.from("customer_collection_accounts").select("balance").eq("tenant_id", tenantId).eq("customer_id", id).maybeSingle(),
      supabase.from("late_fees").select("amount,amount_paid,waived_amount,loans!inner(customer_id,status)").eq("tenant_id", tenantId).eq("status", "open").eq("loans.customer_id", id).eq("loans.status", "active"),
    ]);
    if (!promises.error && !activities.error && !account.error && !lateFees.error) {
      collections = {
        // Cuotas pendientes más mora abierta, como en Promesas de pago.
        balance: centsToDecimal((lateFees.data ?? []).reduce((total, fee) => total + decimalToCents(fee.amount) - decimalToCents(fee.amount_paid) - decimalToCents(fee.waived_amount), decimalToCents(account.data?.balance ?? 0))),
        promises: (promises.data ?? []).map((row) => ({ id: row.id, amount: String(row.amount), paidAmount: String(row.paid_amount), date: row.promised_date, note: row.note, status: row.status, statusLabel: promiseLabels[row.status] ?? row.status, by: row.created_by_name, createdAt: row.created_at })),
        activities: (activities.data ?? []).map((row) => ({ id: row.id, kind: activityKinds[row.kind] ?? row.kind, note: row.note, followUpDate: row.follow_up_date, closed: Boolean(row.closed_at), by: row.created_by_name, createdAt: row.created_at })),
      };
    }
  }

  return mobileJson({
    id: customer.id, name: customer.full_name, identityNumber: customer.identity_number, photoVersion: photo.data?.updated_at ?? null,
    responsible: responsibleLabel(customer.created_by, customer.created_by_name),
    phone: customer.phone, email: customer.email, socialMedia: customer.social_media, address: customer.address, sector: customer.sector, homeReference: customer.home_reference,
    homeLocation: customer.home_location, workAddress: customer.work_address, job: [customer.occupation, file.employer].filter(Boolean).join(" · ") || null,
    monthlyIncome: file.monthlyIncome, verifiedMonthlyIncome: file.verifiedMonthlyIncome, reference: file.referenceSummary, createdAt: customer.created_at,
    evaluation: {
      status: evaluation.status, totalScore: evaluation.totalScore, riskLevel: evaluation.riskLevel, riskLabel: evaluation.riskLabel, verificationState: evaluation.verificationState,
      evaluatedAt: saved.data?.created_at ?? null, algorithmVersion: evaluation.algorithmVersion,
      monthlyPaymentCapacity: evaluation.monthlyPaymentCapacity, maxDebtToIncomePercent: evaluation.policySnapshot.maxDebtToIncomePercent,
      recommendedMaxPrincipal: evaluation.recommendedMaxPrincipal, recommendedMaxSalePrice: evaluation.recommendedMaxSalePrice,
      recommendedDownPayment: evaluation.recommendedDownPayment, downPaymentPercent: evaluation.policySnapshot.downPaymentPercent, recommendedTermMonths: evaluation.recommendedTermMonths,
      missingFields: evaluation.missingFields, positiveDrivers: evaluation.positiveDrivers, negativeDrivers: evaluation.negativeDrivers,
      factors: evaluation.factors.map(({ key, label, score, maxScore, status, summary }) => ({ key, label, score, maxScore, status, summary })),
    },
    history: {
      activeLoans: history.activeLoansCount, balance: history.activePrincipalBalance, paid: history.paidInstallmentsCount, overdue: history.overdueInstallmentsCount,
      daysPastDue: history.maxDaysPastDue, completed: history.completedLoansCount, declaredDebts: file.existingMonthlyDebts, verifiedDebts: file.verifiedMonthlyDebts,
    },
    level: level?.programEnabled ? level : null,
    collections,
  });
}
