import { evaluateCustomerCredit, riskLabelForLevel, type CreditPolicySettings, type CreditRiskLevel, type InternalPaymentHistoryInput } from "@/modules/credit-evaluation/engine";

// Lo comparten las páginas web de clientes y la API de la app de administración: ambas deben mostrar lo mismo.

type ApplicantSnapshot = {
  employer?: string | null;
  monthlyIncome?: string | number | null;
  reference?: { name?: string | null; phone?: string | null; identityNumber?: string | null } | null;
};

/** Datos del expediente; lo que falta se completa con las últimas solicitudes del cliente. */
// Las columnas vienen tipadas como `any` desde Supabase; se confía en el select.
export function resolveCustomerFile(customer: any, applications: { quote_snapshot: unknown }[] | null) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const applicantFallback = (applications ?? [])
    .map((app) => (app.quote_snapshot as { applicant?: ApplicantSnapshot } | null)?.applicant)
    .find(
      (app) =>
        app && (app.employer || app.monthlyIncome || app.reference?.name || app.reference?.phone),
    );

  const employer = customer.employer || applicantFallback?.employer || null;
  const monthlyIncome =
    customer.monthly_income !== null && customer.monthly_income !== undefined
      ? String(customer.monthly_income)
      : applicantFallback?.monthlyIncome !== null &&
          applicantFallback?.monthlyIncome !== undefined &&
          String(applicantFallback.monthlyIncome).trim() !== ""
        ? String(applicantFallback.monthlyIncome)
        : null;
  const verifiedMonthlyIncome =
    customer.verified_monthly_income !== null && customer.verified_monthly_income !== undefined
      ? String(customer.verified_monthly_income)
      : null;
  const otherVerifiableIncome =
    customer.other_verifiable_income !== null && customer.other_verifiable_income !== undefined
      ? String(customer.other_verifiable_income)
      : null;
  const essentialMonthlyExpenses =
    customer.essential_monthly_expenses !== null &&
    customer.essential_monthly_expenses !== undefined
      ? String(customer.essential_monthly_expenses)
      : null;
  const existingMonthlyDebts =
    customer.existing_monthly_debts !== null && customer.existing_monthly_debts !== undefined
      ? String(customer.existing_monthly_debts)
      : null;
  const verifiedMonthlyDebts =
    customer.verified_monthly_debts !== null && customer.verified_monthly_debts !== undefined
      ? String(customer.verified_monthly_debts)
      : null;
  const monthlyRentExpense =
    customer.monthly_rent_expense !== null && customer.monthly_rent_expense !== undefined
      ? String(customer.monthly_rent_expense)
      : null;

  const referenceName = customer.reference_name || applicantFallback?.reference?.name || null;
  const referencePhone = customer.reference_phone || applicantFallback?.reference?.phone || null;
  const referenceIdentityNumber = customer.reference_identity_number || applicantFallback?.reference?.identityNumber || null;
  const referenceSummary =
    referenceName || referencePhone || referenceIdentityNumber
      ? [referenceName, referencePhone, referenceIdentityNumber ? `Cédula: ${referenceIdentityNumber}` : null].filter(Boolean).join(" · ")
      : "No registrada";

  return { employer, monthlyIncome, verifiedMonthlyIncome, otherVerifiableIncome, essentialMonthlyExpenses, existingMonthlyDebts, verifiedMonthlyDebts, monthlyRentExpense, referenceName, referencePhone, referenceIdentityNumber, referenceSummary };
}

export function evaluateCustomerFile(
  customer: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  file: ReturnType<typeof resolveCustomerFile>,
  history: InternalPaymentHistoryInput,
  policy: CreditPolicySettings,
) {
  return evaluateCustomerCredit(
    {
      identityNumber: customer.identity_number,
      phone: customer.phone,
      address: customer.address,
      occupation: customer.occupation,
      employmentType: customer.employment_type,
      employer: file.employer,
      employmentTenureMonths: customer.employment_tenure_months,
      declaredMonthlyIncome: file.monthlyIncome,
      verifiedMonthlyIncome: file.verifiedMonthlyIncome,
      otherVerifiableIncome: file.otherVerifiableIncome,
      essentialMonthlyExpenses: file.essentialMonthlyExpenses,
      existingMonthlyDebts: file.existingMonthlyDebts,
      verifiedMonthlyDebts: file.verifiedMonthlyDebts,
      dependentsCount: customer.dependents_count,
      housingType: customer.housing_type,
      monthlyRentExpense: file.monthlyRentExpense,
      referenceName: file.referenceName,
      referencePhone: file.referencePhone,
      workReferenceName: customer.work_reference_name,
      workReferencePhone: customer.work_reference_phone,
      incomeVerificationStatus: customer.income_verification_status,
      identityVerificationStatus: customer.identity_verification_status,
      employmentVerificationStatus: customer.employment_verification_status,
      financialDataConsent: customer.financial_data_consent,
    },
    history,
    policy,
  );
}

type SavedEvaluation = { status: string; total_score: number | null; risk_level: string; recommended_max_sale_price: string | number };

/** Calificación de la lista de clientes: la última guardada o, si no hay, una calculada con los datos del expediente. */
export function customerListEvaluation(
  row: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  saved: SavedEvaluation | undefined,
  policy: CreditPolicySettings | undefined,
) {
  if (saved) {
    const riskLevel = (saved.risk_level as CreditRiskLevel) ?? "unrated";
    return { status: saved.status, totalScore: saved.total_score, riskLevel, riskLabel: riskLabelForLevel(riskLevel), maxPrice: String(saved.recommended_max_sale_price ?? "0.00") };
  }
  const result = evaluateCustomerCredit(
    {
      identityNumber: row.identity_number,
      occupation: row.occupation,
      employmentType: row.employment_type,
      employer: row.employer,
      employmentTenureMonths: row.employment_tenure_months,
      declaredMonthlyIncome: row.monthly_income,
      verifiedMonthlyIncome: row.verified_monthly_income,
      incomeVerificationStatus: row.income_verification_status,
      identityVerificationStatus: row.identity_verification_status,
    },
    undefined,
    policy,
  );
  return { status: result.status, totalScore: result.totalScore, riskLevel: result.riskLevel, riskLabel: result.riskLabel, maxPrice: result.recommendedMaxSalePrice };
}
