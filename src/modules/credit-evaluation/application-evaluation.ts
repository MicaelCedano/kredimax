import { compareRequestedDeviceWithCapacity, evaluateCustomerCredit, type CreditPolicySettings, type InternalPaymentHistoryInput } from "@/modules/credit-evaluation/engine";

export type EvaluationCustomerRow = {
  identity_number: string | null; phone: string | null; address: string | null; occupation: string | null; employment_type: string | null;
  employer: string | null; employment_tenure_months: number | null; monthly_income: string | number | null; verified_monthly_income: string | number | null;
  other_verifiable_income: string | number | null; essential_monthly_expenses: string | number | null; existing_monthly_debts: string | number | null;
  verified_monthly_debts: string | number | null; dependents_count: number | null; housing_type: string | null; monthly_rent_expense: string | number | null;
  reference_name: string | null; reference_phone: string | null; work_reference_name: string | null; work_reference_phone: string | null;
  income_verification_status: string | null; identity_verification_status: string | null; employment_verification_status: string | null; financial_data_consent: boolean | null;
};

export type EvaluationQuote = {
  applicant?: { monthlyIncome?: string | null; incomeSource?: string | null; averageBankBalance?: string | null; employer?: string | null; reference?: { name: string; phone: string } | null };
  salePrice?: string; fixedInstallment?: string; frequency?: string;
};

/** Base de la regla del 30%: balance promedio (negocio propio) o sueldo mensual (empleado). */
export function capacityBasisForApplicant(input: { incomeSource?: string | null; averageBankBalance?: string | null; monthlyIncome?: string | number | null }) {
  return input.incomeSource === "business_owner" ? input.averageBankBalance || null : input.monthlyIncome ?? null;
}

/** Misma evaluación que muestra la ficha web de la solicitud; la usa también la API de la app móvil. */
export function evaluateApplicationCustomer(
  // Las columnas vienen tipadas como `any` desde Supabase; se confía en el select.
  customer: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  quote: EvaluationQuote,
  history: InternalPaymentHistoryInput,
  policy: CreditPolicySettings,
) {
  const c = customer as EvaluationCustomerRow;
  const evaluation = evaluateCustomerCredit(
    {
      identityNumber: c.identity_number,
      phone: c.phone,
      address: c.address,
      occupation: c.occupation,
      employmentType: c.employment_type,
      employer: c.employer || quote.applicant?.employer || null,
      employmentTenureMonths: c.employment_tenure_months,
      declaredMonthlyIncome: c.monthly_income ?? quote.applicant?.monthlyIncome ?? null,
      verifiedMonthlyIncome: c.verified_monthly_income,
      otherVerifiableIncome: c.other_verifiable_income,
      essentialMonthlyExpenses: c.essential_monthly_expenses,
      existingMonthlyDebts: c.existing_monthly_debts,
      verifiedMonthlyDebts: c.verified_monthly_debts,
      dependentsCount: c.dependents_count,
      housingType: c.housing_type,
      monthlyRentExpense: c.monthly_rent_expense,
      referenceName: c.reference_name || quote.applicant?.reference?.name || null,
      referencePhone: c.reference_phone || quote.applicant?.reference?.phone || null,
      workReferenceName: c.work_reference_name,
      workReferencePhone: c.work_reference_phone,
      incomeVerificationStatus: c.income_verification_status,
      identityVerificationStatus: c.identity_verification_status,
      employmentVerificationStatus: c.employment_verification_status,
      financialDataConsent: c.financial_data_consent,
      capacityBasisMonthly: capacityBasisForApplicant({
        incomeSource: quote.applicant?.incomeSource,
        averageBankBalance: quote.applicant?.averageBankBalance,
        monthlyIncome: c.verified_monthly_income || c.monthly_income || quote.applicant?.monthlyIncome,
      }),
    } as Parameters<typeof evaluateCustomerCredit>[0],
    history,
    policy,
  );
  const comparison = quote.salePrice && quote.fixedInstallment
    ? compareRequestedDeviceWithCapacity({
        evaluation,
        requestedSalePrice: quote.salePrice,
        fixedInstallment: quote.fixedInstallment,
        frequency: quote.frequency === "fortnightly" ? "fortnightly" : "monthly",
        policy,
      })
    : null;
  return { evaluation, comparison };
}
