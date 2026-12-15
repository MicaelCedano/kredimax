// Borrador automático de la solicitud de financiamiento.
// Se guarda en este navegador (localStorage), con una sola clave por empresa y usuario:
// por eso nunca puede haber dos borradores activos para la misma persona.
// Los archivos adjuntos no se guardan en el borrador.

export const DRAFT_VERSION = 1;
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** Campos no controlados del formulario que se guardan por nombre. */
export const DRAFT_FIELD_NAMES = [
  "customerFullName", "customerPhone", "customerAddress", "workAddress", "homeLocation",
  "referenceName", "referenceIdentityNumber", "referencePhone",
  "referenceConsent", "documentConsent", "condition",
] as const;

export type DraftCustomer = {
  id: string; branch_id: string | null; full_name: string; identity_number: string | null; phone: string | null; address: string | null;
  employer?: string | null; monthly_income?: string | number | null; reference_name?: string | null; reference_phone?: string | null;
  reference_relationship?: string | null; reference_identity_number?: string | null;
};

export type ApplicationDraft = {
  v: number;
  savedAt: number;
  step: number;
  customerMode: "existing" | "new";
  customerId: string;
  customer: DraftCustomer | null;
  branchId: string;
  incomeSource: string;
  customerIdentityNumber: string;
  customerQuery: string;
  employer: string;
  monthlyIncome: string;
  referenceRelationship: string;
  category: string;
  modelChoice: string;
  storageGb: string;
  brand: string;
  model: string;
  imei: string;
  salePrice: string;
  downPaymentPercent: string;
  downPaymentAmount?: string;
  termMonths: number;
  frequency: "monthly" | "fortnightly";
  fields: Record<string, string>;
};

export function draftStorageKey(scope: string) { return `kredimax:application-draft:${scope}`; }

const str = (value: unknown) => (typeof value === "string" ? value : "");

export function parseDraft(raw: string | null, now = Date.now()): ApplicationDraft | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<ApplicationDraft> | null;
    if (!data || typeof data !== "object" || data.v !== DRAFT_VERSION) return null;
    const savedAt = Number(data.savedAt);
    if (!Number.isFinite(savedAt) || now - savedAt > DRAFT_MAX_AGE_MS) return null;
    const fields: Record<string, string> = {};
    for (const name of DRAFT_FIELD_NAMES) { const value = (data.fields as Record<string, unknown> | undefined)?.[name]; if (typeof value === "string") fields[name] = value; }
    const customer = data.customer && typeof data.customer === "object" && typeof data.customer.id === "string" ? data.customer as DraftCustomer : null;
    const step = Number(data.step);
    const term = Number(data.termMonths);
    return {
      v: DRAFT_VERSION, savedAt, step: Number.isInteger(step) && step >= 0 && step <= 3 ? step : 0,
      customerMode: data.customerMode === "existing" && customer ? "existing" : "new",
      customerId: customer ? customer.id : "", customer, branchId: str(data.branchId), incomeSource: str(data.incomeSource),
      customerIdentityNumber: str(data.customerIdentityNumber), customerQuery: str(data.customerQuery), employer: str(data.employer),
      monthlyIncome: str(data.monthlyIncome), referenceRelationship: str(data.referenceRelationship), category: str(data.category), modelChoice: str(data.modelChoice), storageGb: str(data.storageGb),
      brand: str(data.brand), model: str(data.model), imei: str(data.imei), salePrice: str(data.salePrice), downPaymentPercent: str(data.downPaymentPercent), downPaymentAmount: str(data.downPaymentAmount),
      termMonths: Number.isFinite(term) ? term : 0, frequency: data.frequency === "fortnightly" ? "fortnightly" : "monthly", fields,
    };
  } catch { return null; }
}

/** Un borrador vacío no se guarda: evita avisos de "borrador activo" sin datos reales. */
export function draftHasContent(draft: ApplicationDraft): boolean {
  if (draft.customer || draft.customerIdentityNumber.trim() || draft.employer.trim() || draft.monthlyIncome.trim() || draft.model.trim() || draft.imei.trim() || draft.salePrice.trim() || draft.brand.trim()) return true;
  return ["customerFullName", "customerPhone", "customerAddress", "workAddress", "homeLocation", "referenceName", "referenceIdentityNumber", "referencePhone"].some((name) => (draft.fields[name] ?? "").trim());
}

export function draftSummary(draft: ApplicationDraft): { customer: string; device: string } {
  const customer = (draft.customer?.full_name ?? draft.fields.customerFullName ?? "").trim();
  const device = [draft.brand, draft.model].map((part) => part.trim()).filter(Boolean).join(" ");
  return { customer: customer || "Cliente sin nombre", device: device || "Equipo sin definir" };
}

export function loadDraft(scope: string): ApplicationDraft | null {
  try { return parseDraft(window.localStorage.getItem(draftStorageKey(scope))); } catch { return null; }
}
export function saveDraft(scope: string, draft: ApplicationDraft): boolean {
  try { window.localStorage.setItem(draftStorageKey(scope), JSON.stringify(draft)); return true; } catch { return false; }
}
export function clearDraft(scope: string) {
  try { window.localStorage.removeItem(draftStorageKey(scope)); } catch { /* sin almacenamiento disponible */ }
}
