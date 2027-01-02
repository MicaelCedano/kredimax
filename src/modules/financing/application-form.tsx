"use client";

import Link from "next/link";
import { canHideBranchSelector } from "@/lib/branch-ui";
import { PanelHeading } from "@/components/ui/panel-heading";
import { MoneyInput } from "@/components/forms/money-input";
import { Fragment, useActionState, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useFormStatus } from "react-dom";
import { ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, ClipboardList, FileClock, Gauge, ShieldAlert, Smartphone, Trash2, UserRound } from "lucide-react";
import { clearDraft, DRAFT_FIELD_NAMES, DRAFT_VERSION, draftHasContent, saveDraft, type ApplicationDraft } from "@/modules/financing/application-draft";
import { calculateFinancingQuote, downPaymentOptions, effectiveAnnualRatePercent, hasAdvisoryRecovery, parseMoneyToCents, resolveDownPaymentPercent, type FinancingSettings } from "@/modules/financing/calculator";
import {
  createCreditApplication,
  lookupCustomerByIdentityNumber,
  searchCustomersForApplication,
  type CustomerCreditSummaryForApplication,
} from "@/modules/financing/actions";
import {
  compareRequestedDeviceWithCapacity,
  EMPTY_PAYMENT_HISTORY,
  evaluateCustomerCredit,
  resolveCreditPolicy,
} from "@/modules/credit-evaluation/engine";
import { formatDop } from "@/lib/format-money";
import { PRODUCT_CATEGORIES, identifierValidationMessage, isPhoneCategory, STORAGE_CHOICES, storageLabel, type ProductModelOption } from "@/modules/catalog/categories";
import { applicationFields } from "@/modules/financing/application-errors";
import { capacityBasisForApplicant } from "@/modules/credit-evaluation/application-evaluation";
import { applicationIncomeSources, businessDocumentRequirements, businessDocumentsUnavailableMessage } from "@/modules/financing/application-income";
import { DOCUMENT_CONSENT_TEXT } from "@/modules/financing/customer-documents";
import { BusinessDocumentInputs } from "@/modules/financing/business-document-inputs";
import { hasVariableInstallments, InstallmentSummary } from "@/modules/financing/installment-summary";
import { fetchLevelTerms } from "@/modules/levels/terms-action";
import { effectiveMinDownPercent, isCreditBlocked, levelDownPaymentOptions, levelTermOptions, type LevelTerms } from "@/modules/levels/terms";
import { LevelTermsCard } from "@/modules/levels/level-terms-card";
import { DownPaymentSelector } from "@/modules/financing/down-payment-selector";
import { FinancingPeriodSelector } from "@/modules/financing/period-selector";
import { RecoverySummary } from "@/modules/financing/recovery-summary";
import { firstPaymentDate } from "@/modules/financing/schedule-dates";
import { formatIdentityInput, formatInputElement, formatMoneyInput, formatPhoneInput, normalizeMoneyInput, REFERENCE_RELATIONSHIPS, uppercaseCustomerName } from "@/modules/financing/input-format";
import { COMPANY_PHONE_EXISTING_MESSAGE, COMPANY_PHONE_MESSAGE } from "@/lib/validation/company-phone";

type CustomerOption = {
  id: string;
  branch_id: string | null;
  full_name: string;
  identity_number: string | null;
  phone: string | null;
  address: string | null;
  employer?: string | null;
  monthly_income?: string | number | null;
  reference_name?: string | null;
  reference_phone?: string | null;
  reference_relationship?: string | null;
  reference_identity_number?: string | null;
  credit_evaluation?: CustomerCreditSummaryForApplication;
};
type BranchOption = { id: string; name: string };

function currency(amount: string | number) {
  return formatDop(amount);
}

function Field({ label, children, hint, error }: { label: string; children: React.ReactNode; hint?: string; error?: string }) {
  return <label data-error={Boolean(error)} className="block text-sm font-semibold text-secondary">{label}{children}{error ? <span className="mt-2 block text-xs font-medium leading-5 text-danger">{error}</span> : hint && <span className="mt-2 block text-xs font-normal leading-5 text-muted">{hint}</span>}</label>;
}

function SaveButton({ blocked = false }: { blocked?: boolean }) {
  const { pending } = useFormStatus();
  return <button disabled={pending || blocked} aria-busy={pending} className="km-primary w-full disabled:cursor-wait disabled:opacity-70"><ClipboardList size={16}/>{pending ? "Guardando y enviando..." : "Guardar y enviar a evaluación"}</button>;
}

const applicationErrorMessages: Record<string, string> = {
  forbidden: "No tienes permiso para crear esta solicitud en la sucursal seleccionada.",
  "tenant-suspended": "La empresa está suspendida y no puede recibir solicitudes.",
  unavailable: "No se pudo consultar la información necesaria. Tus datos siguen en el formulario; vuelve a intentar.",
  "invalid-form": "Hay datos con formato inválido. Revisa los campos indicados abajo.",
  "business-documents-invalid": "Revisa los archivos adjuntos requeridos para negocio propio.",
  "application-drive-not-configured": businessDocumentsUnavailableMessage,
  "document-consent-required": "Confirma el consentimiento del cliente.",
  "customer-document-invalid": "Revisa el archivo de la cédula.",
  "application-drive-upload-failed": "No se pudieron guardar los archivos. Vuelve a intentarlo.",
  "invalid-customer": "Revisa el nombre y los datos del cliente.",
  "company-phone": COMPANY_PHONE_MESSAGE,
  "company-phone-existing": COMPANY_PHONE_EXISTING_MESSAGE,
  "customer-not-found": "El cliente seleccionado ya no está disponible. Búscalo de nuevo.",
  "branch-required": "Selecciona una sucursal válida.",
  "customer-branch-mismatch": "La sucursal debe coincidir con la asignada al cliente.",
  "term-not-allowed": "El plazo seleccionado ya no está habilitado en la configuración.",
  "reference-consent-required": "Confirma la autorización para registrar la referencia personal.",
  "invalid-reference": "Completa nombre y teléfono de la referencia, o deja ambos vacíos.",
  "invalid-income": "Revisa el ingreso mensual; debe ser un importe válido no negativo.",
  "quote-date-invalid": "La fecha de la primera cuota no es válida.",
  "quote-settings-invalid": "Los ajustes financieros actuales no permiten calcular esta solicitud.",
  "quote-price-invalid": "Revisa el precio del dispositivo.",
  "quote-term-invalid": "El plazo no es válido para esta cotización.",
  "quote-invalid": "No se pudo calcular la cotización. Revisa los datos e inténtalo otra vez.",
  "recovery-review-required": "La cotización requiere revisión antes de poder enviarse.",
  "device-identifier-conflict": "Ese IMEI ya está registrado. Verifica el equipo antes de continuar.",
  "duplicate-customer": "Ya existe un cliente con ese documento; selecciónalo para evitar duplicarlo.",
  duplicate: "Ya existe una solicitud para este envío. Actualiza la lista antes de volver a intentarlo.",
  "credit-limit-exceeded": "El financiamiento supera el crédito disponible del cliente según su nivel. Sube el inicial o revisa el precio.",
  "level-terms-changed": "El nivel o el crédito del cliente cambió mientras llenabas el formulario. Revisa el inicial y el plazo e inténtalo otra vez.",
  "save-error": "No se pudo guardar la solicitud. Tus datos siguen en el formulario; puedes volver a intentar.",
};

export function CreditApplicationForm({ productModels = [], branches, defaultBranchId, settings, submissionKey, today, applicationDriveReady, draft = null, draftScope, onDiscardDraft }: {
  productModels?: ProductModelOption[];
  branches: BranchOption[];
  defaultBranchId: string;
  settings: FinancingSettings;
  submissionKey: string;
  today: string;
  applicationDriveReady: boolean;
  draft?: ApplicationDraft | null;
  draftScope?: string;
  onDiscardDraft?: () => void;
}) {
  const [actionState, formAction] = useActionState(createCreditApplication, null);
  const formRef = useRef<HTMLFormElement>(null);
  const submittedValues = useRef<Record<string, string> | null>(null);
  const [step, setStep] = useState(() => Math.min(draft?.step ?? 0, 2));
  const previousStep = useRef(0);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    const heading = formRef.current?.querySelector<HTMLElement>(`[data-application-step="${step}"] h2`);
    heading?.setAttribute("tabindex", "-1");
    heading?.focus({ preventScroll: true });
  }, [step]);
  const [reviewCustomerName, setReviewCustomerName] = useState(draft?.fields.customerFullName ?? "");
  const [customerMode, setCustomerMode] = useState<"existing" | "new">(draft?.customerMode ?? "new");
  const [incomeSource, setIncomeSource] = useState(draft?.incomeSource ?? "");
  const selectedIncomeSource = customerMode === "new" ? applicationIncomeSources.find(({ value }) => value === incomeSource) : undefined;
  const businessOwner = selectedIncomeSource?.value === "business_owner";
  const [customerQuery, setCustomerQuery] = useState(draft?.customerQuery ?? "");
  const [customerMatches, setCustomerMatches] = useState<CustomerOption[]>([]);
  const [customerSearchState, setCustomerSearchState] = useState<"idle" | "searching" | "ready" | "error">("idle");
  const [customerSearchOffset, setCustomerSearchOffset] = useState(0);
  const [customerSearchHasMore, setCustomerSearchHasMore] = useState(false);
  const [customerIdentityNumber, setCustomerIdentityNumber] = useState(draft?.customerIdentityNumber ?? "");
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOption | null>(draft?.customer ?? null);
  const [branchId, setBranchId] = useState(() => (draft?.branchId && branches.some((branch) => branch.id === draft.branchId) ? draft.branchId : defaultBranchId));
  const hideBranch = canHideBranchSelector(branches.length, defaultBranchId);
  const branchName = branches.find((branch) => branch.id === (selectedCustomer?.branch_id ?? branchId))?.name ?? "Selecciona una sucursal";
  const [customerLookup, setCustomerLookup] = useState<"idle" | "searching" | "found" | "not-found" | "ambiguous" | "unavailable">("idle");
  const [customerId, setCustomerId] = useState(draft?.customerId ?? "");
  const [employerInput, setEmployerInput] = useState(draft?.employer ?? "");
  const [monthlyIncomeInput, setMonthlyIncomeInput] = useState(draft?.monthlyIncome ?? "");
  const [averageBalanceInput, setAverageBalanceInput] = useState("");
  const [referenceRelationship, setReferenceRelationship] = useState(draft?.referenceRelationship ?? "");
  const [brand, setBrand] = useState(draft?.brand ?? "");
  const [category, setCategory] = useState<string>(draft?.category || "phone");
  const [modelChoice, setModelChoice] = useState(draft?.modelChoice ?? "");
  const [customBrandMode, setCustomBrandMode] = useState(draft?.modelChoice === "other" && Boolean(draft?.brand) && !productModels.some((item) => item.category === (draft?.category || "phone") && item.brand === draft?.brand));
  const categoryModels = productModels.filter((item) => item.category === category);
  const categoryBrands = [...new Set(categoryModels.map((item) => item.brand))];
  const brandInCatalog = categoryBrands.includes(brand);
  const brandModels = categoryModels.filter((item) => item.brand === brand);
  const customBrand = categoryBrands.length === 0 || customBrandMode;
  const [model, setModel] = useState(draft?.model ?? "");
  const [storageGb, setStorageGb] = useState(draft?.storageGb ?? "");
  const selectedProduct = brandModels.find((item) => item.id === modelChoice);
  const storageOptions = selectedProduct?.storageOptions ?? [];
  // Models without their own capacities (custom models, new releases) use the standard list.
  const storageChoices: readonly number[] = storageOptions.length > 0 ? storageOptions : STORAGE_CHOICES;
  const [imei, setImei] = useState(draft?.imei ?? "");
  const [imeiTouched, setImeiTouched] = useState(false);
  const imeiError = imeiTouched ? identifierValidationMessage(category, imei) : undefined;
  const [salePrice, setSalePrice] = useState(draft?.salePrice ?? "");
  const [downPaymentChoice, setDownPaymentPercent] = useState(() => {
    const permitted = downPaymentOptions(settings.downPaymentPercent);
    const saved = draft?.downPaymentPercent ? permitted.find((percent) => Number(percent) === Number(draft.downPaymentPercent)) : undefined;
    if (saved !== undefined) return resolveDownPaymentPercent(saved, settings.downPaymentPercent);
    return resolveDownPaymentPercent(permitted.find((percent) => Number(percent) === 30) ?? "", settings.downPaymentPercent);
  });
  const defaultTermMonths = settings.allowedTerms.includes(6) ? 6 : settings.allowedTerms[0] ?? 12;
  const draftTerm = draft && settings.allowedTerms.includes(draft.termMonths) ? draft.termMonths : null;
  const [termChoice, setTermMonths] = useState(draftTerm ?? defaultTermMonths);
  const [frequency, setFrequency] = useState<"monthly" | "fortnightly">(draftTerm !== null && draft ? draft.frequency : "fortnightly");

  // --- Programa de niveles: condiciones del cliente (solo ayuda visual; el servidor las vuelve a validar) ---
  const [levelTerms, setLevelTerms] = useState<LevelTerms | null>(null);
  const [levelLoading, setLevelLoading] = useState(false);
  const levelPrice = (() => { try { const value = normalizeMoneyInput(salePrice); return /^\d+(\.\d{1,2})?$/.test(value) && Number(value) > 0 ? value : ""; } catch { return ""; } })();
  const levelCustomerKey = customerMode === "existing" ? customerId : "";
  useEffect(() => {
    if (customerMode === "existing" && !levelCustomerKey) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLevelLoading(true);
      fetchLevelTerms(customerMode === "existing" ? levelCustomerKey : null, levelPrice)
        .then((result) => { if (!cancelled) setLevelTerms(result.status === "ok" ? result.terms : null); })
        .catch(() => { if (!cancelled) setLevelTerms(null); })
        .finally(() => { if (!cancelled) setLevelLoading(false); });
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [customerMode, levelCustomerKey, levelPrice]);
  const levelTermsForCustomer = customerMode === "existing" && !levelCustomerKey ? null : levelTerms;
  const programTerms = levelTermsForCustomer?.programEnabled ? levelTermsForCustomer : null;
  const effectiveMin = (() => {
    if (!programTerms) return null;
    if (!levelPrice) return programTerms.minDownPaymentPercent;
    try { return effectiveMinDownPercent({ salePrice: levelPrice, levelPercent: programTerms.minDownPaymentPercent, availableCredit: programTerms.availableCredit }).percent; }
    catch { return programTerms.effectiveMinDownPaymentPercent; }
  })();
  const creditBlocked = Boolean(programTerms && effectiveMin && levelPrice && isCreditBlocked(effectiveMin));
  const downOptions = programTerms && effectiveMin && !creditBlocked ? levelDownPaymentOptions(effectiveMin) : downPaymentOptions(settings.downPaymentPercent);
  const termChoices = levelTermOptions(settings.allowedTerms, levelTermsForCustomer);
  // Si lo elegido ya no cumple el nivel (otro cliente, otro precio), se usa el mínimo o un plazo permitido.
  // Nunca se baja lo que el cajero eligió de más.
  const downPaymentPercent = programTerms && effectiveMin && !creditBlocked && Number(downPaymentChoice) < Number(effectiveMin) ? effectiveMin : downPaymentChoice;
  // Inicial escrito como monto en pesos (opcional): manda sobre el porcentaje si llega al mínimo.
  const [downAmountInput, setDownAmountInput] = useState(draft?.downPaymentAmount ?? "");
  const downAmountCheck = (() => { try {
    let amount = ""; try { amount = normalizeMoneyInput(downAmountInput); } catch { return { value: "", error: "Escribe un monto válido." }; }
    if (!amount) return { value: "", error: "" };
    if (!levelPrice) return { value: "", error: "Escribe primero el precio del equipo." };
    const price = parseMoneyToCents(levelPrice); const cents = parseMoneyToCents(amount);
    if (cents >= price) return { value: "", error: "El inicial debe ser menor que el precio del equipo." };
    let min: bigint;
    if (programTerms) { try { min = effectiveMinDownPercent({ salePrice: levelPrice, levelPercent: programTerms.minDownPaymentPercent, availableCredit: programTerms.availableCredit }).amountCents; } catch { min = 0n; } }
    else { const cfg = BigInt(Math.round(Number(settings.downPaymentPercent) * 100)); min = (price * (cfg > 0n && cfg < 3000n ? cfg : 3000n) + 5000n) / 10000n; }
    if (cents < min) return { value: "", error: `El inicial mínimo es ${currency((Number(min) / 100).toFixed(2))}.` };
    return { value: amount, error: "" };
  } catch { return { value: "", error: "Escribe un monto válido, con hasta dos decimales." }; } })();
  const downPaymentAmount = downAmountCheck.value;
  const termMonths = programTerms && termChoices.length > 0 && !termChoices.includes(termChoice) ? (termChoices.includes(6) ? 6 : termChoices[0]) : termChoice;

  // --- Borrador automático (un solo borrador por usuario, guardado en este navegador) ---
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(draft?.savedAt ?? null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const draftTimer = useRef<number | null>(null);
  const submitting = useRef(false);
  const discarded = useRef(false);
  const snapshot = useRef<ApplicationDraft | null>(null);
  const latest = useRef<() => ApplicationDraft | null>(() => null);
  useEffect(() => {
    latest.current = () => {
      const form = formRef.current;
      if (!form) return null;
      const fields: Record<string, string> = {};
      for (const name of DRAFT_FIELD_NAMES) {
        const el = form.elements.namedItem(name);
        if (el instanceof HTMLInputElement && el.type === "checkbox") fields[name] = el.checked ? "on" : "";
        else if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) fields[name] = el.value;
      }
      return {
        v: DRAFT_VERSION, savedAt: Date.now(), step, customerMode, customerId,
        customer: customerMode === "existing" ? selectedCustomer : null, branchId, incomeSource, customerIdentityNumber, customerQuery,
        employer: employerInput, monthlyIncome: monthlyIncomeInput, referenceRelationship, category, modelChoice, storageGb, brand, model, imei, salePrice,
        downPaymentPercent, downPaymentAmount: downAmountInput, termMonths, frequency, fields,
      };
    };
  });
  const persistDraft = useCallback(() => {
    if (!draftScope || submitting.current) return;
    const current = latest.current();
    if (!current || !draftHasContent(current)) return;
    if (saveDraft(draftScope, current)) setDraftSavedAt(current.savedAt);
  }, [draftScope]);
  const scheduleDraftSave = useCallback(() => {
    if (!draftScope) return;
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    snapshot.current = latest.current();
    draftTimer.current = window.setTimeout(persistDraft, 700);
  }, [draftScope, persistDraft]);
  useEffect(() => { scheduleDraftSave(); }, [scheduleDraftSave, step, customerMode, customerId, branchId, incomeSource, customerIdentityNumber, customerQuery, employerInput, monthlyIncomeInput, referenceRelationship, category, modelChoice, storageGb, brand, model, imei, salePrice, downPaymentPercent, downAmountInput, termMonths, frequency]);
  useEffect(() => {
    const flush = () => { if (draftTimer.current) { window.clearTimeout(draftTimer.current); persistDraft(); } };
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      const pending = draftTimer.current !== null;
      if (draftTimer.current) window.clearTimeout(draftTimer.current);
      if (!draftScope || discarded.current) return;
      if (submitting.current) {
        // El envío redirige y el formulario se desmonta. Si el destino es el inicio de sesión (sesión vencida)
        // la solicitud no se creó: se conserva el borrador. En cualquier otro destino se considera enviada.
        window.setTimeout(() => { if (!window.location.pathname.startsWith("/login")) clearDraft(draftScope); }, 400);
      } else if (pending && snapshot.current && draftHasContent(snapshot.current)) {
        // Navegación normal dentro de la app dentro de la ventana de espera: no perder lo último escrito.
        saveDraft(draftScope, { ...snapshot.current, savedAt: Date.now() });
      }
    };
  }, [persistDraft, draftScope]);
  useEffect(() => { if (actionState) submitting.current = false; }, [actionState]);
  // Restaura los campos no controlados una sola vez al montar con un borrador.
  useEffect(() => {
    if (!draft || !formRef.current) return;
    for (const [name, value] of Object.entries(draft.fields)) {
      const el = formRef.current.elements.namedItem(name);
      if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = value === "on";
      else if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) el.value = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar
  }, []);
  const firstInstallmentDate = firstPaymentDate(today, frequency);
  const quoteResult = useMemo(() => {
    if (!salePrice || !firstInstallmentDate) return { quote: null, error: "" };
    try {
      return { quote: calculateFinancingQuote({
        salePrice: normalizeMoneyInput(salePrice), deviceCost: normalizeMoneyInput(salePrice),
        downPaymentPercent, downPaymentAmount: downPaymentAmount || undefined,
        annualRatePercent: settings.annualRatePercent,
        legalExpenses: settings.legalExpenses,
        termMonths, frequency, firstInstallmentDate,
        today,
        recoveryTargetPercent: settings.recoveryTargetPercent,
        recoveryEnabled: settings.recoveryEnabled,
      }), error: "" };
    } catch (error) {
      return { quote: null, error: error instanceof Error ? error.message : "No se pudo calcular la cotización." };
    }
  }, [salePrice, downPaymentPercent, downPaymentAmount, settings, termMonths, frequency, firstInstallmentDate, today]);
  const quote = quoteResult.quote;
  const serverFieldErrors = actionState?.fieldErrors ?? {};

  // Active internal credit evaluation for selected existing customer or live new customer input
  const activeCreditSummary = useMemo((): CustomerCreditSummaryForApplication | null => {
    // Regla del 30%: sueldo (empleado) o balance promedio del estado de cuenta (negocio propio).
    const capacityBasisMonthly = capacityBasisForApplicant({
      incomeSource: businessOwner ? "business_owner" : "employee",
      averageBankBalance: normalizeMoneyInput(averageBalanceInput) || null,
      monthlyIncome: normalizeMoneyInput(monthlyIncomeInput) || selectedCustomer?.monthly_income || null,
    });
    // Cliente existente con capacidad 0 (mora o riesgo alto): se respeta su evaluación real, que sí conoce su historial.
    const storedBlocksFinancing = customerMode === "existing" && selectedCustomer?.credit_evaluation?.status === "complete" && Number(selectedCustomer.credit_evaluation.monthlyPaymentCapacity) <= 0;
    if (storedBlocksFinancing && selectedCustomer?.credit_evaluation) return selectedCustomer.credit_evaluation;
    if (!capacityBasisMonthly && customerMode === "existing" && selectedCustomer?.credit_evaluation && !monthlyIncomeInput.trim()) {
      return selectedCustomer.credit_evaluation;
    }
    const policy = resolveCreditPolicy(null, settings);
    const liveEval = evaluateCustomerCredit(
      {
        identityNumber: customerMode === "existing" ? selectedCustomer?.identity_number : customerIdentityNumber,
        employer: employerInput || selectedCustomer?.employer || null,
        declaredMonthlyIncome: normalizeMoneyInput(monthlyIncomeInput) || selectedCustomer?.monthly_income || null,
        capacityBasisMonthly,
      },
      EMPTY_PAYMENT_HISTORY,
      policy,
    );
    if (!capacityBasisMonthly && customerMode === "existing" && selectedCustomer?.credit_evaluation && selectedCustomer.credit_evaluation.status === "complete") {
      return selectedCustomer.credit_evaluation;
    }
    return {
      status: liveEval.status,
      totalScore: liveEval.totalScore,
      riskLevel: liveEval.riskLevel,
      riskLabel: liveEval.riskLabel,
      verificationState: liveEval.verificationState,
      monthlyPaymentCapacity: liveEval.monthlyPaymentCapacity,
      recommendedMaxPrincipal: liveEval.recommendedMaxPrincipal,
      recommendedMaxSalePrice: liveEval.recommendedMaxSalePrice,
      recommendedDownPayment: liveEval.recommendedDownPayment,
      recommendedTermMonths: liveEval.recommendedTermMonths,
      evaluatedAt: null,
    };
  }, [customerMode, selectedCustomer, customerIdentityNumber, employerInput, monthlyIncomeInput, averageBalanceInput, businessOwner, settings]);

  const capacityComparison = useMemo(() => {
    if (!activeCreditSummary || !quote) return null;
    return compareRequestedDeviceWithCapacity({
      evaluation: activeCreditSummary,
      requestedSalePrice: quote.salePrice,
      fixedInstallment: quote.fixedInstallment,
      frequency: quote.frequency,
    });
  }, [activeCreditSummary, quote]);

  function applyCustomerAdditionalFields(customer: CustomerOption | null) {
    setReferenceRelationship(customer?.reference_relationship ?? "");
    setEmployerInput(customer?.employer ?? "");
    setMonthlyIncomeInput(
      customer?.monthly_income !== null && customer?.monthly_income !== undefined
        ? formatMoneyInput(String(customer.monthly_income), true)
        : "",
    );
    const form = formRef.current;
    if (!form) return;
    const setInput = (name: string, val: string) => {
      const el = form.elements.namedItem(name);
      if (el instanceof HTMLInputElement) el.value = val;
    };
    setInput("employer", customer?.employer ?? "");
    setInput("monthlyIncome", customer?.monthly_income !== null && customer?.monthly_income !== undefined ? formatMoneyInput(String(customer.monthly_income), true) : "");
    setInput("referenceName", customer?.reference_name ?? "");
    setInput("referenceIdentityNumber", customer?.reference_identity_number ?? "");
    setInput("referencePhone", formatPhoneInput(customer?.reference_phone ?? ""));
    const consentEl = form.elements.namedItem("referenceConsent");
    if (consentEl instanceof HTMLInputElement && consentEl.type === "checkbox") {
      consentEl.checked = true;
    }
  }

  function selectExistingCustomer(customer: CustomerOption) {
    setCustomerId(customer.id);
    setSelectedCustomer(customer);
    if (customer.branch_id) setBranchId(customer.branch_id);
    applyCustomerAdditionalFields(customer);
  }

  function focusField(name: string) {
    const targetStep = applicationFields[name]?.step;
    if (targetStep === undefined) return;
    setStep(targetStep);
    requestAnimationFrame(() => {
      const fieldName = name === "branchId" ? "branchSelector" : name === "customerId" ? "customerSearch" : name;
      const control = formRef.current?.elements.namedItem(fieldName);
      const field = control instanceof RadioNodeList ? Array.from(control).find((item) => item instanceof HTMLInputElement && item.checked) : control;
      if (field instanceof HTMLElement) { field.focus(); field.scrollIntoView({ block: "center", behavior: "instant" }); }
    });
  }

  useEffect(() => {
    if (!actionState || !submittedValues.current || !formRef.current) return;
    for (const [name, value] of Object.entries(submittedValues.current)) {
      const field = formRef.current.elements.namedItem(name);
      if (field instanceof RadioNodeList) {
        for (const item of Array.from(field)) {
          if (item instanceof HTMLInputElement && (item.type === "checkbox" || item.type === "radio")) item.checked = value === item.value;
        }
      } else if (field instanceof HTMLInputElement && field.type === "checkbox") {
        field.checked = value === "on";
      } else if ((field instanceof HTMLInputElement && field.type !== "file") || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
        field.value = value;
      }
    }
    const summary = formRef.current.querySelector<HTMLElement>("[data-application-errors]");
    summary?.focus();
    summary?.scrollIntoView({ block: "center" });
  }, [actionState]);

  useEffect(() => {
    const identity = customerIdentityNumber.trim();
    if (customerMode !== "new" || identity.length < 6) return;

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await lookupCustomerByIdentityNumber(identity);
        if (!active) return;
        if (result.status === "found") {
          setSelectedCustomer(result.customer);
          setCustomerId(result.customer.id);
          if (result.customer.branch_id) setBranchId(result.customer.branch_id);
          setCustomerMode("existing");
          setCustomerLookup("found");
          applyCustomerAdditionalFields(result.customer);
        } else {
          setCustomerLookup(result.status);
        }
      } catch {
        if (active) setCustomerLookup("unavailable");
      }
    }, 450);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [customerIdentityNumber, customerMode]);

  useEffect(() => {
    const term = customerQuery.trim();
    if (customerMode !== "existing" || term.length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      if (active) setCustomerSearchState("searching");
      try {
        const result = await searchCustomersForApplication(term, 0);
        if (!active) return;
        if (result.status !== "ok") { setCustomerMatches([]); setCustomerSearchHasMore(false); setCustomerSearchState("error"); return; }
        setCustomerMatches(result.customers); setCustomerSearchOffset(result.customers.length);
        setCustomerSearchHasMore(result.hasMore); setCustomerSearchState("ready");
      } catch {
        if (active) { setCustomerMatches([]); setCustomerSearchHasMore(false); setCustomerSearchState("error"); }
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [customerMode, customerQuery]);

  async function loadMoreCustomers() {
    if (!customerSearchHasMore || customerSearchState === "searching") return;
    setCustomerSearchState("searching");
    try {
      const result = await searchCustomersForApplication(customerQuery, customerSearchOffset);
      if (result.status !== "ok") { setCustomerSearchState("error"); return; }
      setCustomerMatches((current) => [...current, ...result.customers]);
      setCustomerSearchOffset((current) => current + result.customers.length);
      setCustomerSearchHasMore(result.hasMore); setCustomerSearchState("ready");
    } catch { setCustomerSearchState("error"); }
  }

  function startNewCustomer() {
    setCustomerMode("new");
    setIncomeSource("");
    setCustomerId("");
    setSelectedCustomer(null);
    setCustomerIdentityNumber("");
    setCustomerQuery(""); setCustomerMatches([]); setCustomerSearchHasMore(false);
    setCustomerLookup("idle");
    setBranchId(defaultBranchId);
    applyCustomerAdditionalFields(null);
  }

  function nextStep() {
    if (step === 1) {
      setImeiTouched(true);
      const field = formRef.current?.elements.namedItem("imei");
      if (field instanceof HTMLInputElement) field.setCustomValidity(identifierValidationMessage(category, imei) ?? "");
    }
    if (step === 2 && downAmountCheck.error) { document.querySelector<HTMLInputElement>('input[aria-label="Inicial en pesos"]')?.focus(); return; }
    const fields = formRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[data-application-step="${step}"] input, [data-application-step="${step}"] select, [data-application-step="${step}"] textarea`);
    for (const field of fields ?? []) {
      if (!field.reportValidity()) return;
    }
    if (formRef.current) {
      const values = new FormData(formRef.current);
      setReviewCustomerName(selectedCustomer?.full_name ?? String(values.get("customerFullName") ?? ""));
    }
    setStep((current) => Math.min(3, current + 1));
    formRef.current?.scrollIntoView({ block: "start" });
  }

  function preserveSubmission(event: FormEvent<HTMLFormElement>) {
    if (step < 3) { event.preventDefault(); nextStep(); return; }
    if (identifierValidationMessage(category, imei)) {
      event.preventDefault(); setImeiTouched(true); focusField("imei"); return;
    }
    if (downAmountCheck.error) { event.preventDefault(); setStep(2); return; }
    submitting.current = true;
    const data = new FormData(event.currentTarget);
    submittedValues.current = Object.fromEntries(Array.from(data.entries(), ([name, field]) => [name, typeof field === "string" ? field : ""]));
  }

  return <form ref={formRef} action={formAction} onSubmit={preserveSubmission} onInput={scheduleDraftSave} onChange={scheduleDraftSave} onKeyDown={(event) => {
    if (event.key === "Enter" && step < 3 && event.target instanceof HTMLInputElement && event.target.type !== "file") { event.preventDefault(); nextStep(); }
  }} onInvalidCapture={(event) => {
    const field = event.target;
    if (!(field instanceof HTMLElement)) return;
    if (field instanceof HTMLInputElement && field.name === "imei") setImeiTouched(true);
    const panel = field.closest<HTMLElement>("[data-application-step]");
    if (panel?.hidden) setStep(Number(panel.dataset.applicationStep));
    requestAnimationFrame(() => {
      field.focus({ preventScroll: true });
      (field.closest("label") ?? field).scrollIntoView({ block: "center", behavior: "instant" });
    });
  }} className="application-flow grid scroll-mt-24 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(290px,320px)]">
    <input type="hidden" name="submissionKey" value={submissionKey}/>
    <input type="hidden" name="customerMode" value={customerMode}/>
    <input type="hidden" name="customerId" value={customerId}/>
    <input type="hidden" name="branchId" value={selectedCustomer?.branch_id ?? branchId}/>
    {actionState?.state && <section data-application-errors tabIndex={-1} role="alert" className="rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger lg:col-span-2"><p className="font-semibold">No se guardó la solicitud.</p><p className="mt-1">{applicationErrorMessages[actionState.state] ?? "No se pudo guardar. Los datos se conservaron; vuelve a intentar."}</p>{Object.keys(serverFieldErrors).length > 0 && <ul className="mt-3 space-y-2">{Object.entries(serverFieldErrors).map(([name,message])=><li key={name}><button type="button" onClick={()=>focusField(name)} className="text-left text-sm underline decoration-rose-300 underline-offset-4 hover:decoration-rose-700"><b>{applicationFields[name]?.label ?? name}:</b> {message} → Corregir</button></li>)}</ul>}</section>}
    {draftScope && draftSavedAt !== null && <div role="status" aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-line bg-accent-soft px-4 py-2.5 text-xs text-accent lg:col-span-2">
      <span className="inline-flex items-center gap-2 font-semibold"><FileClock size={15} aria-hidden/>Borrador activo · guardado automáticamente a las {new Intl.DateTimeFormat("es-DO", { hour: "numeric", minute: "2-digit", timeZone: "America/Santo_Domingo" }).format(draftSavedAt)}</span>
      {confirmDiscard
        ? <span className="inline-flex items-center gap-2"><span className="text-secondary">¿Descartar todo lo escrito?</span><button type="button" onClick={() => { submitting.current = false; discarded.current = true; onDiscardDraft?.(); }} className="font-bold text-danger underline">Sí, descartar</button><button type="button" onClick={() => setConfirmDiscard(false)} className="font-semibold underline">Cancelar</button></span>
        : <button type="button" onClick={() => setConfirmDiscard(true)} className="inline-flex items-center gap-1.5 font-semibold underline"><Trash2 size={13} aria-hidden/>Descartar borrador</button>}
    </div>}
    <nav aria-label="Progreso de solicitud" className="lg:col-span-2"><div className="mb-3 flex items-center justify-between text-xs text-muted"><span aria-live="polite">Paso {step + 1} de 4</span><span>{["Datos del cliente", "Dispositivo", "Condiciones financieras", "Revisión y envío"][step]}</span></div><div role="progressbar" aria-label="Avance de la solicitud" aria-valuemin={0} aria-valuemax={4} aria-valuenow={step + 1} className="mb-3 h-1 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-brand transition-[width] duration-200" style={{ width: `${(step + 1) * 25}%` }}/></div>
      <ol className="grid grid-cols-4 gap-2 rounded-xl border border-line bg-surface p-2 sm:gap-3 sm:p-3">{["Cliente", "Equipo", "Condiciones", "Revisión"].map((label, index) => <li key={label}><button type="button" disabled={index > step} aria-current={step === index ? "step" : undefined} onClick={() => setStep(index)} className={`flex min-h-12 w-full flex-col items-center justify-center gap-1.5 rounded-lg px-1 py-2 text-[11px] font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:text-xs ${step === index ? "bg-accent-soft text-accent" : index < step ? "text-secondary hover:bg-subtle" : "text-muted"}`}><span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] ${step === index ? "bg-blue-700 text-white" : index < step ? "bg-positive-soft text-positive" : "bg-soft text-muted"}`}>{index < step ? <Check size={13}/> : index + 1}</span>{label}</button></li>)}</ol>
    </nav>
    <div className="space-y-5">
      <section data-application-step="0" hidden={step !== 0} className="km-panel p-5 sm:p-6">
        <PanelHeading title="Datos del cliente" description="Registra un cliente nuevo o selecciona un expediente existente aquí mismo." icon={UserRound} inset="form"/>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Tipo de cliente">
          <button type="button" aria-pressed={customerMode === "existing"} onClick={() => { setCustomerMode("existing"); setCustomerLookup("idle"); setCustomerSearchState("idle"); setCustomerMatches([]); }} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${customerMode === "existing" ? "border-blue-700 bg-accent-soft text-accent" : "border-line text-secondary hover:bg-subtle"}`}>Cliente existente</button>
          <button type="button" aria-pressed={customerMode === "new"} onClick={startNewCustomer} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${customerMode === "new" ? "border-blue-700 bg-accent-soft text-accent" : "border-line text-secondary hover:bg-subtle"}`}>Registrar cliente nuevo</button>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          {customerMode === "existing" ? <Fragment key="existing-customer">
            <Field label="Buscar cliente por nombre, cédula o teléfono *"><input name="customerSearch" required={!customerId} minLength={customerId ? undefined : 2} value={customerQuery} onChange={(event) => { setCustomerQuery(event.target.value); setCustomerMatches([]); setCustomerSearchState("idle"); setCustomerSearchOffset(0); setCustomerSearchHasMore(false); }} autoComplete="off" maxLength={80} placeholder="Escribe al menos dos caracteres" className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal" /></Field>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-line sm:col-span-2" aria-live="polite">
              {customerSearchState === "idle" && <p className="p-3 text-xs text-muted">Busca por nombre, documento o teléfono y selecciona el expediente correcto.</p>}
              {customerSearchState === "searching" && <p className="p-3 text-xs text-muted">Buscando clientes…</p>}
              {customerSearchState === "error" && <p role="alert" className="p-3 text-xs text-danger">No se pudo consultar la base de clientes. Vuelve a intentar la búsqueda.</p>}
              {customerSearchState === "ready" && !customerMatches.length && <p className="p-3 text-xs text-muted">No encontramos coincidencias. Puedes registrar un cliente nuevo.</p>}
              {customerMatches.map((customer) => <button key={customer.id} type="button" aria-pressed={customerId === customer.id} onClick={() => selectExistingCustomer(customer)} className={`block w-full border-b border-line p-3 text-left text-xs last:border-0 hover:bg-accent-soft ${customerId === customer.id ? "bg-accent-soft" : "bg-surface"}`}><div className="flex items-center justify-between gap-2"><b>{uppercaseCustomerName(customer.full_name)}</b>{customer.credit_evaluation?.status === "complete" && customer.credit_evaluation.totalScore !== null && <span className="rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold text-secondary">Score {customer.credit_evaluation.totalScore}/100 · Máx. {currency(customer.credit_evaluation.recommendedMaxSalePrice)}</span>}</div><span className="mt-1 block text-muted">{customer.identity_number ?? "Sin documento"} · {customer.phone ?? "Sin teléfono"}{customer.employer ? ` · ${customer.employer}` : ""}</span></button>)}
              {customerSearchHasMore && <button type="button" disabled={customerSearchState === "searching"} onClick={loadMoreCustomers} className="w-full p-3 text-xs font-semibold text-accent disabled:text-muted">Cargar más resultados</button>}
            </div>
            {selectedCustomer && selectedCustomer.id === customerId && <div role="status" className="rounded-lg border border-positive-line bg-positive-soft p-3 text-xs leading-5 text-positive sm:col-span-2"><b>Cliente encontrado y seleccionado.</b> Se usará su expediente existente: {uppercaseCustomerName(selectedCustomer.full_name)}{selectedCustomer.identity_number ? ` · ${selectedCustomer.identity_number}` : ""}{selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ""}{selectedCustomer.employer ? ` · ${selectedCustomer.employer}` : ""}</div>}
          </Fragment> : <Fragment key="new-customer">
            <Field label="Nombre completo *"><input required name="customerFullName" minLength={2} autoComplete="name" maxLength={200} onChange={(event) => formatInputElement(event.currentTarget, uppercaseCustomerName, true)} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="NOMBRE Y APELLIDOS"/></Field>
            <Field label="Cédula o documento"><input name="customerIdentityNumber" autoComplete="off" maxLength={40} value={customerIdentityNumber} onChange={(event) => setCustomerIdentityNumber(formatInputElement(event.currentTarget, formatIdentityInput))} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="000-0000000-0"/></Field>
            {(customerLookup !== "idle" || (customerMode === "new" && customerIdentityNumber.trim().length >= 6)) && <p aria-live="polite" className="text-xs leading-5 text-secondary sm:col-span-2">{customerLookup === "idle" ? "Buscando cliente por cédula…" : customerLookup === "not-found" ? "No existe un cliente con esta cédula; se registrará uno nuevo." : customerLookup === "ambiguous" ? "Hay más de un expediente con esta cédula. Selecciona el cliente existente para evitar duplicarlo." : customerLookup === "unavailable" ? "No se pudo consultar la cédula ahora. Puedes continuar y el sistema verificará duplicados al guardar." : "Cliente encontrado y seleccionado."}</p>}
            <Field label="Teléfono del cliente"><input name="customerPhone" type="tel" autoComplete="tel" maxLength={40} onChange={(event) => formatInputElement(event.currentTarget, formatPhoneInput)} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="809-000-0000"/></Field>
            <Field label="Dirección *" error={serverFieldErrors.customerAddress}><input required name="customerAddress" autoComplete="street-address" pattern=".*\S.*" maxLength={500} aria-invalid={Boolean(serverFieldErrors.customerAddress)} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="Calle, número y sector"/></Field>
          </Fragment>}
          {hideBranch ? null : (
          <Field label="Sucursal de origen *"><select required name="branchSelector" value={selectedCustomer?.branch_id ?? branchId} onChange={(event) => setBranchId(event.target.value)} disabled={customerMode === "existing" && Boolean(selectedCustomer?.branch_id)} className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal disabled:bg-subtle"><option value="" disabled>Selecciona una sucursal</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></Field>)}
        </div>
        <div className="mb-3 mt-7 border-t border-line pt-5"><h3 className="text-sm font-bold">Ingresos y referencia personal</h3></div><div className="grid gap-4 sm:grid-cols-2">
          {customerMode === "new" && (
            <div className="sm:col-span-2">
              <Field label="Fuente de ingresos *" error={serverFieldErrors.incomeSource}>
                <select required name="incomeSource" value={incomeSource} onChange={(event) => setIncomeSource(event.target.value)} aria-invalid={Boolean(serverFieldErrors.incomeSource)} className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal">
                  <option value="" disabled>Selecciona la fuente de ingresos</option>
                  {applicationIncomeSources.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Field>
            </div>
          )}
          <Field label={businessOwner ? "Nombre del negocio *" : "Empleo / empresa *"} error={serverFieldErrors.employer}><input name="employer" required pattern=".*\S.*" maxLength={160} aria-invalid={Boolean(serverFieldErrors.employer)} value={employerInput} onChange={(event) => setEmployerInput(event.target.value)} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" /></Field>
          <Field label="Ingreso mensual (RD$)"><MoneyInput name="monthlyIncome" inputMode="decimal" maxLength={18} placeholder="0.00" value={monthlyIncomeInput} onChange={(event) => setMonthlyIncomeInput(formatInputElement(event.currentTarget, formatMoneyInput))} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></Field>
          <Field label="Dirección del trabajo" error={serverFieldErrors.workAddress}><input name="workAddress" maxLength={500} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="Calle, número, sector · opcional"/></Field>
          <Field label="Ubicación de la casa"><input name="homeLocation" maxLength={500} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="Enlace de Google Maps o referencia · opcional"/></Field>
          {businessOwner && (
            <div className="sm:col-span-2">
              <Field label="Balance promedio del estado de cuenta (últimos 6 meses, RD$) *" error={serverFieldErrors.averageBankBalance}>
                <MoneyInput name="averageBankBalance" required inputMode="decimal" maxLength={18} placeholder="0.00" value={averageBalanceInput} onChange={(event) => setAverageBalanceInput(formatInputElement(event.currentTarget, formatMoneyInput))} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/>
              </Field>
              <p className="mt-1 text-[11px] text-muted">Se financia como máximo el 30% de este balance (cuota mensual); la cuota quincenal es la mitad.</p>
            </div>
          )}
          {businessOwner && (
            <BusinessDocumentInputs driveReady={applicationDriveReady} fieldErrors={serverFieldErrors}/>
          )}
          <Field label="Parentesco de referencia"><select name="referenceRelationship" value={referenceRelationship} onChange={(event) => setReferenceRelationship(event.target.value)} className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal"><option value="">Selecciona un parentesco</option>{REFERENCE_RELATIONSHIPS.map((relationship) => <option key={relationship} value={relationship}>{relationship}</option>)}</select></Field>
          <Field label="Nombre de referencia"><input name="referenceName" maxLength={160} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="Nombre y apellidos de la persona"/></Field>
          <Field label="Cédula de referencia" error={serverFieldErrors.referenceIdentityNumber}><input name="referenceIdentityNumber" inputMode="numeric" maxLength={13} pattern="[0-9]{3}-[0-9]{7}-[0-9]" aria-invalid={Boolean(serverFieldErrors.referenceIdentityNumber)} onChange={(event) => formatInputElement(event.currentTarget, formatIdentityInput)} className="km-input mt-1.5 w-full" placeholder="000-0000000-0 · opcional"/></Field>
          <Field label="Teléfono de referencia"><input type="tel" name="referencePhone" maxLength={40} onChange={(event) => formatInputElement(event.currentTarget, formatPhoneInput)} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal" placeholder="809-000-0000"/></Field>
        </div>
        <label className="mt-3 flex items-start gap-2 text-[11px] leading-4 text-secondary"><input type="checkbox" name="referenceConsent" defaultChecked className="mt-0.5 accent-blue-700"/><span>Confirmo que tengo autorización para registrar los datos de contacto de esta referencia. Se guarda solo si completo nombre y teléfono.</span></label>

        <label className="mt-3 flex items-start gap-2 text-[11px] leading-4 text-secondary"><input type="checkbox" name="documentConsent" required className="mt-0.5 accent-blue-700"/><span><b>Consentimiento del cliente *</b> {DOCUMENT_CONSENT_TEXT}</span></label>
        {serverFieldErrors.documentConsent && <p role="alert" className="mt-1 text-xs text-danger">{serverFieldErrors.documentConsent}</p>}
        <label className="mt-3 block text-xs font-semibold text-secondary">Cédula del cliente (opcional; PDF o imagen, 4 MB máx.)
          <input type="file" name="identityDocument" accept="application/pdf,image/jpeg,image/png,image/webp" className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/>
        </label>
        {serverFieldErrors.identityDocument && <p role="alert" className="mt-1 text-xs text-danger">{serverFieldErrors.identityDocument}</p>}
        <label className="mt-3 block text-xs font-semibold text-secondary">Carta de trabajo del cliente (opcional; PDF o imagen, 4 MB máx.)
          <input type="file" name="workLetterDocument" accept="application/pdf,image/jpeg,image/png,image/webp" className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/>
        </label>
        {serverFieldErrors.workLetterDocument && <p role="alert" className="mt-1 text-xs text-danger">{serverFieldErrors.workLetterDocument}</p>}

        {/* Loaded Customer Credit Evaluation Summary inside Step 0 */}
        {activeCreditSummary && (customerMode === "existing" ? Boolean(selectedCustomer) : Boolean(monthlyIncomeInput.trim())) && (
          <div className="mt-5 rounded-xl border border-accent-line bg-accent-soft/60 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                <Gauge size={15} className="text-accent" aria-hidden />
                Evaluación crediticia interna vigente
              </span>
              <span className="rounded-full bg-surface px-2.5 py-0.5 font-bold text-accent shadow-xs">
                {activeCreditSummary.status === "complete" && activeCreditSummary.totalScore !== null
                  ? `Score ${activeCreditSummary.totalScore}/100 · ${activeCreditSummary.riskLabel}`
                  : "Evaluación incompleta"}
              </span>
            </div>
            {activeCreditSummary.status === "complete" ? (
              <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-accent-line pt-3 sm:grid-cols-3 lg:grid-cols-5">
                <div>
                  <dt className="text-muted">Capacidad mensual (30%)</dt>
                  <dd className="km-amount mt-0.5 font-bold text-ink">{currency(activeCreditSummary.monthlyPaymentCapacity)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Capacidad quincenal (30%)</dt>
                  <dd className="km-amount mt-0.5 font-bold text-ink">{currency(Math.round((Number(activeCreditSummary.monthlyPaymentCapacity) / 2) * 100) / 100)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Capital financiable máx.</dt>
                  <dd className="km-amount mt-0.5 font-bold text-accent">{currency(activeCreditSummary.recommendedMaxPrincipal)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Precio máx. sugerido</dt>
                  <dd className="km-amount mt-0.5 font-bold text-positive">{currency(activeCreditSummary.recommendedMaxSalePrice)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Inicial sugerida</dt>
                  <dd className="km-amount mt-0.5 font-bold text-ink">{currency(activeCreditSummary.recommendedDownPayment)}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-secondary">
                Registra el ingreso mensual del cliente para conocer su límite de financiamiento recomendado.
              </p>
            )}
          </div>
        )}
      </section>

      <section data-application-step="1" hidden={step !== 1} className="km-panel p-5 sm:p-6">
        <PanelHeading title="Datos del equipo" description="Identifica el equipo que se entregará al cliente." icon={Smartphone} inset="form"/>
        <p className="mb-3 rounded-lg bg-subtle px-3 py-2 text-[11px] leading-5 text-secondary">No hace falta registrar el costo de compra. El precio de venta será la referencia para medir la recuperación.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Tipo de producto *"><select required name="category" value={category} onChange={(event) => { setCategory(event.target.value); setStorageGb(""); setCustomBrandMode(false); setModelChoice(""); setBrand(""); setModel(""); }} className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal">{PRODUCT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
          {customBrand ? <Field label="Marca *"><input required name="brand" value={brand} onChange={(event) => setBrand(event.target.value)} maxLength={80} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/>{categoryBrands.length > 0 && <button type="button" onClick={() => { setCustomBrandMode(false); setModelChoice(""); setBrand(""); setModel(""); }} className="mt-1.5 text-xs font-semibold text-accent">Elegir de la lista</button>}</Field>
          : <Field label="Marca *"><select required value={brandInCatalog ? brand : ""} onChange={(event) => { const next = event.target.value; setStorageGb(""); setCustomBrandMode(next === "other"); setModelChoice(next === "other" ? "other" : ""); setBrand(next === "other" ? "" : next); setModel(""); }} className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal"><option value="">Selecciona una marca</option>{categoryBrands.map((item) => <option key={item} value={item}>{item}</option>)}<option value="other">Otra marca (personalizada)</option></select><input type="hidden" name="brand" value={brand}/></Field>}
          {customBrand || modelChoice === "other" ? <Field label="Modelo *"><input required name="model" value={model} onChange={(event) => setModel(event.target.value)} maxLength={120} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/>{!customBrand && <button type="button" onClick={() => { setModelChoice(""); setModel(""); }} className="mt-1.5 text-xs font-semibold text-accent">Elegir de la lista</button>}</Field>
          : <Field label="Modelo *"><select required disabled={!brandInCatalog} value={modelChoice} onChange={(event) => { const next = event.target.value; setStorageGb(""); setModelChoice(next); setModel(brandModels.find((item) => item.id === next)?.model ?? ""); }} className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal"><option value="">{brandInCatalog ? "Selecciona un modelo" : "Primero elige la marca"}</option>{brandModels.map((item) => <option key={item.id} value={item.id}>{item.model}</option>)}<option value="other">Otro modelo (personalizado)</option></select><input type="hidden" name="model" value={model}/></Field>}
          {isPhoneCategory(category) ? <Field label="Capacidad (GB) *" error={serverFieldErrors.storageGb}><select required name="storageGb" value={storageGb} onChange={(event) => setStorageGb(event.target.value)} className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal"><option value="">Selecciona la capacidad</option>{storageChoices.map((gb) => <option key={gb} value={gb}>{storageLabel(gb)}</option>)}{storageGb && !storageChoices.includes(Number(storageGb)) && <option value={storageGb}>{storageLabel(Number(storageGb))}</option>}</select></Field> : <input type="hidden" name="storageGb" value=""/>}
          <Field label={isPhoneCategory(category) ? "IMEI *" : "Serial *"} error={imeiError ?? serverFieldErrors.imei} hint={isPhoneCategory(category) ? "Escribe los 15 dígitos del IMEI real del equipo." : "Escribe el número de serie del producto (4 a 20 letras o números)."}><input required name="imei" aria-invalid={Boolean(imeiError ?? serverFieldErrors.imei)} value={imei} onBlur={() => setImeiTouched(true)} onChange={(event) => { setImei(event.target.value); event.target.setCustomValidity(identifierValidationMessage(category, event.target.value) ?? ""); }} inputMode={isPhoneCategory(category) ? "numeric" : "text"} maxLength={isPhoneCategory(category) ? 15 : 20} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 font-mono text-sm font-normal"/></Field>
          <Field label="Condición *"><select name="condition" required defaultValue="new" className="km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal"><option value="new">Nuevo</option><option value="used">Usado</option></select></Field>
          <Field label="Precio de venta (RD$) *" hint="Los separadores de miles se agregan automáticamente; puedes incluir hasta dos decimales."><MoneyInput required name="salePrice" type="text" inputMode="decimal" autoComplete="off" spellCheck={false} maxLength={18} placeholder="0.00" value={salePrice} onChange={(event) => setSalePrice(formatInputElement(event.currentTarget, formatMoneyInput))} className="km-input mt-1.5 w-full rounded-lg border border-field-border px-3 py-2.5 text-sm font-normal"/></Field>
          {hideBranch ? null : <Field label="Inventario de origen"><input readOnly value={branchName} className="km-input mt-1.5 w-full rounded-lg border border-line bg-subtle px-3 py-2.5 text-sm font-normal text-secondary"/></Field>}
        </div>
        {capacityComparison && (
          <div className={`mt-5 rounded-xl border p-4 text-xs ${capacityComparison.exceedsSalePriceLimit || capacityComparison.exceedsMonthlyCapacity ? "border-warning-line bg-warning-soft text-warning" : "border-positive-line bg-positive-soft text-positive"}`}>
            <p className="flex items-center gap-1.5 font-bold">
              {capacityComparison.exceedsSalePriceLimit || capacityComparison.exceedsMonthlyCapacity ? <ShieldAlert size={15} className="shrink-0 text-warning"/> : <CheckCircle2 size={15} className="shrink-0 text-positive"/>}
              Comparativa con capacidad crediticia del cliente
            </p>
            <p className="mt-1 leading-5">{capacityComparison.recommendationText}</p>
            {capacityComparison.alerts.length > 0 && (
              <ul className="mt-2 space-y-1 text-[11px]">
                {capacityComparison.alerts.map((alert) => <li key={alert}>• {alert}</li>)}
              </ul>
            )}
          </div>
        )}
      </section>

      <section data-application-step="2" hidden={step !== 2} className="km-panel p-5 sm:p-6">
        <PanelHeading title="Condiciones financieras" description="Los valores predeterminados los controla administración." icon={CalendarDays} inset="form"/>
        <div className="grid gap-5 sm:grid-cols-2">
          {programTerms && effectiveMin && <LevelTermsCard terms={programTerms} effectiveMinPercent={effectiveMin} blocked={creditBlocked} loading={levelLoading}/>}
          <DownPaymentSelector levelOptions={programTerms && !creditBlocked ? downOptions : undefined} value={downPaymentPercent} allowedOptions={downOptions} onChange={(value) => { setDownAmountInput(""); setDownPaymentPercent(value); }} error={serverFieldErrors.downPaymentPercent}/>
          <Field label="O escribe el inicial en pesos (RD$)" hint="Opcional. Si el cliente quiere dar un monto exacto, escríbelo aquí; debe ser igual o mayor al mínimo. Las cuotas se recalculan con ese monto.">
            <MoneyInput autoComplete="off" spellCheck={false} maxLength={18} value={downAmountInput} onChange={(event) => setDownAmountInput(formatInputElement(event.currentTarget, formatMoneyInput))} placeholder="Ej. 30,000.00" aria-label="Inicial en pesos"/>
            {downAmountCheck.error && <p role="alert" className="mt-1 text-xs text-danger">{downAmountCheck.error}</p>}
          </Field>
          <input type="hidden" name="downPaymentAmount" value={downPaymentAmount}/>
          <FinancingPeriodSelector allowedTerms={termChoices} termMonths={termMonths} frequency={frequency} onTermChange={setTermMonths} onFrequencyChange={setFrequency} termError={serverFieldErrors.termMonths} frequencyError={serverFieldErrors.frequency} quote={quote} today={today} recoveryTargetPercent={settings.recoveryTargetPercent}/>
          <Field label="Tasa simple anual configurada"><input readOnly value={`${settings.annualRatePercent}%`} className="km-input mt-1.5 w-full rounded-lg border border-line bg-subtle px-3 py-2.5 text-sm font-normal"/></Field>
          <Field label="Interés aplicado al plazo" hint={`${Number(effectiveAnnualRatePercent(termMonths, settings.annualRatePercent))}% anual × ${termMonths}/12 meses. Se calcula una sola vez sobre el capital financiado.`}><input readOnly value={`${new Intl.NumberFormat("es-DO", { maximumFractionDigits: 2 }).format(Number(effectiveAnnualRatePercent(termMonths, settings.annualRatePercent)) * termMonths / 12)}% en ${termMonths} meses`} className="km-input mt-1.5 w-full rounded-lg border border-line bg-subtle px-3 py-2.5 text-sm font-normal"/></Field>
          <Field label="Gastos legales configurados"><input readOnly value={currency(settings.legalExpenses)} className="km-input mt-1.5 w-full rounded-lg border border-line bg-subtle px-3 py-2.5 text-sm font-normal"/></Field>
          <Field label="Primera cuota estimada" hint="Estimada. Al aprobar, todas las cuotas caen el 15 y el 30; la primera cobra solo los días de interés hasta el próximo 15 o 30."><input readOnly type="date" name="firstInstallmentDate" value={firstInstallmentDate} className="km-input mt-1.5 w-full rounded-lg border border-line bg-subtle px-3 py-2.5 text-sm font-normal"/></Field>
          <Field label="Fecha de última cuota" hint="Se actualiza según la primera cuota, el plazo y la frecuencia elegidos."><input readOnly type="date" value={quote?.finalDueDate ?? ""} className="km-input mt-1.5 w-full rounded-lg border border-line bg-subtle px-3 py-2.5 text-sm font-normal"/></Field>
        </div>
        <section aria-label="Resumen de cuotas en tiempo real" aria-live="polite" aria-atomic="true" className="mt-6 border-t border-line pt-5">
          {quote ? <><dl className="mb-4 grid gap-3 rounded-2xl bg-subtle p-4 text-xs sm:grid-cols-3"><div><dt className="text-muted">Monto inicial ({Number(quote.downPaymentPercent)}%)</dt><dd className="km-amount mt-1 text-base font-semibold text-ink">{currency(quote.downPayment)}</dd></div><div><dt className="text-muted">Saldo financiado</dt><dd className="km-amount mt-1 text-base font-semibold text-ink">{currency(quote.principal)}</dd></div><div><dt className="text-muted">{hasVariableInstallments(quote.schedule) ? "Primera cuota" : "Cuota fija"} · {quote.frequency === "fortnightly" ? "quincenal" : "mensual"}</dt><dd className="km-amount mt-1 text-base font-semibold text-accent">{currency(quote.fixedInstallment)}</dd></div></dl>{!hasVariableInstallments(quote.schedule) && <p className="rounded-xl border border-accent-line bg-accent-soft p-4 text-sm text-accent">{quote.installmentCount} cuotas de <b>{currency(quote.fixedInstallment)}</b>.</p>}</> : <p className="text-sm text-muted">Completa el precio del equipo para ver las cuotas actualizadas aquí.</p>}
        </section>
      </section>
      {step === 3 && <section data-application-step="3" className="km-panel km-step-panel p-5 sm:p-6" aria-labelledby="application-review-title">
        <PanelHeading id="application-review-title" title="Revisa tu solicitud" description="Confirma el cliente, el equipo y las condiciones antes de enviarla a evaluación." icon={ClipboardList} inset="form"/>
        {selectedIncomeSource && (
          <dl className="mt-5 rounded-lg bg-subtle px-3 py-2 text-sm">
            <div className="flex flex-wrap justify-between gap-2 py-1">
              <dt className="text-muted">Fuente de ingresos</dt>
              <dd className="font-semibold text-ink">{selectedIncomeSource.label}</dd>
            </div>
            {selectedIncomeSource.value === "business_owner" && (
              <div className="flex flex-wrap justify-between gap-2 py-1">
                <dt className="text-muted">Documentos para negocio propio</dt>
                <dd className="font-semibold text-ink">{businessDocumentRequirements.length} archivos seleccionados</dd>
              </div>
            )}
          </dl>
        )}
        <dl className="mt-6 divide-y divide-line text-sm">{[["Cliente", uppercaseCustomerName(selectedCustomer?.full_name ?? reviewCustomerName)], ...(hideBranch ? [] : [["Sucursal", branchName]]), ["Equipo", `${brand} ${model}${storageGb ? ` ${storageLabel(Number(storageGb))}` : ""}`], ["IMEI", imei], ["Precio de venta", quote ? currency(quote.salePrice) : "—"], ["Inicial elegido", quote ? `${Number(quote.downPaymentPercent)}% · ${currency(quote.downPayment)}` : `${Number(downPaymentPercent)}%`], ["Límite recomendado al cliente", activeCreditSummary?.status === "complete" ? currency(activeCreditSummary.recommendedMaxSalePrice) : "Evaluación incompleta"], ["Plazo y frecuencia", `${termMonths} meses · ${frequency === "fortnightly" ? "Quincenal" : "Mensual"}`], ["Primera cuota", firstInstallmentDate], ["Última cuota", quote?.finalDueDate ?? "—"]].map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted">{label}</dt><dd className="break-words text-right font-semibold text-ink">{value}</dd></div>)}</dl>
        {capacityComparison && (capacityComparison.exceedsSalePriceLimit || capacityComparison.exceedsMonthlyCapacity) && (
          <div role="status" className="mt-4 rounded-lg border border-warning-line bg-warning-soft p-3 text-xs leading-5 text-warning">
            <b>Aviso de límite orientativo:</b> Esta solicitud supera la capacidad o el precio máximo sugerido para el cliente ({currency(capacityComparison.recommendedMaxSalePrice)}). Puedes enviarla igualmente para revisión manual por el personal autorizado.
          </div>
        )}
        <p className="mt-5 rounded-lg bg-accent-soft p-3 text-xs leading-5 text-accent">La solicitud quedará pendiente de evaluación. Su aprobación y la activación del financiamiento se realizan después.</p>
      </section>}
      <div className="flex items-center justify-between gap-3">
        {step > 0 ? <button type="button" onClick={() => setStep((current) => current - 1)} className="km-secondary"><ArrowLeft size={15}/>Anterior</button> : <span className="text-xs leading-5 text-muted">Paso {step + 1} de 4</span>}
        {step < 3 && <button type="button" onClick={nextStep} className="km-primary">Continuar<ArrowRight size={16}/></button>}
      </div>
    </div>

    <aside aria-label="Resumen financiero de la solicitud" tabIndex={0} className="space-y-4 lg:sticky lg:top-[96px] lg:max-h-[calc(100dvh-112px)] lg:overflow-y-auto lg:rounded-2xl">
      <section className="km-panel km-quote overflow-hidden">
        <div className="km-wallet px-5 py-6 text-white"><p className="text-xs font-medium text-white">Cotización preliminar · DOP</p><p className="mt-2 text-2xl font-bold">{quote ? currency(quote.fixedInstallment) : "RD$ —"}</p><p className="mt-1 text-xs text-white">{hasVariableInstallments(quote?.schedule) ? "Cuota inicial" : "Cuota fija"} {frequency === "fortnightly" ? "quincenal" : "mensual"} propuesta</p></div>
        {quote ? <div className="space-y-3 p-5 text-xs">
          <div aria-live="polite" className="flex justify-between gap-3"><span className="text-muted">Inicial ({Number(quote.downPaymentPercent)}%)</span><b>{currency(quote.downPayment)}</b></div>
          <div className="flex justify-between gap-3"><span className="text-muted">Capital financiado</span><b>{currency(quote.principal)}</b></div>
          <div className="flex justify-between gap-3"><span className="text-muted">{quote.installmentCount} cuotas · {quote.frequency === "fortnightly" ? "quincenal" : "mensual"}</span><b>{hasVariableInstallments(quote.schedule) ? "Por tramos" : currency(quote.fixedInstallment)}</b></div>
          <div className="flex justify-between gap-3"><span className="text-muted">Primera cuota</span><b>{quote.firstInstallmentDate.split("-").reverse().join("/")}</b></div>
          <div className="flex justify-between gap-3"><span className="text-muted">Última cuota</span><b>{quote.finalDueDate.split("-").reverse().join("/")}</b></div>
          {quote.installmentRounding === "up_50" && <div className="flex justify-between gap-3"><span className="text-muted">Ajuste por redondeo de cuotas</span><b>{currency(quote.proposedAdjustment)}</b></div>}
          {step !== 2 && <InstallmentSummary schedule={quote.schedule} frequency={quote.frequency} paymentDistribution={quote.paymentDistribution}/>}
          <div className="flex justify-between gap-3"><span className="text-muted">Interés del plazo ({new Intl.NumberFormat("es-DO", { maximumFractionDigits: 2 }).format(Number(effectiveAnnualRatePercent(termMonths, settings.annualRatePercent)) * termMonths / 12)}%)</span><b>{currency(quote.baseInterest)}</b></div>
          <div className="flex justify-between gap-3"><span className="text-muted">Gastos legales</span><b>{currency(quote.legalExpenses)}</b></div>
          <div className="flex justify-between gap-3 border-t border-line pt-3"><span className="font-semibold text-secondary">Total estimado al cliente</span><b className="text-sm text-ink">{currency(quote.totalCustomerPays)}</b></div>
          {capacityComparison && (
            <div className={`rounded-lg border p-3 ${capacityComparison.exceedsSalePriceLimit || capacityComparison.exceedsMonthlyCapacity ? "border-warning-line bg-warning-soft text-warning" : "border-positive-line bg-positive-soft text-positive"}`}>
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>Capacidad del cliente</span>
                <span>{activeCreditSummary?.totalScore !== null && activeCreditSummary?.totalScore !== undefined ? `${activeCreditSummary.totalScore}/100` : "Sin calificar"}</span>
              </div>
              <div className="mt-1.5 flex justify-between gap-2 text-[11px]">
                <span>Precio máx. sugerido:</span>
                <b>{currency(capacityComparison.recommendedMaxSalePrice)}</b>
              </div>
              <div className="mt-1 flex justify-between gap-2 text-[11px]">
                <span>Carga mensual propuesta:</span>
                <b>{currency(capacityComparison.monthlyEquivalentInstallment)} / {currency(capacityComparison.monthlyPaymentCapacity)}</b>
              </div>
              {capacityComparison.capacityUtilizationPercent < 999 && (
                <p className="mt-1 text-[11px]">Uso de capacidad mensual: <b>{capacityComparison.capacityUtilizationPercent}%</b></p>
              )}
            </div>
          )}
          <RecoverySummary quote={quote}/>
          {quote.adjustmentRequiresApproval && <div className="rounded-lg border border-warning-line bg-warning-soft p-3 text-[11px] leading-5 text-warning"><b>Ajuste propuesto: {currency(quote.proposedAdjustment)}.</b> No forma parte del interés ni de los gastos legales. Requiere categoría comercial, soporte contractual y aprobación documentada antes de emitir el contrato.</div>}
          {!hasAdvisoryRecovery(quote.paymentDistribution) && !quote.recoveryMet && <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-[11px] leading-5 text-danger">La cotización histórica no alcanza la meta de recuperación pactada.</p>}
          <details className="border-t border-line pt-3"><summary className="cursor-pointer py-1 font-semibold text-accent">Ver cronograma · {quote.installmentCount} cuotas</summary><div className="mt-3 max-h-72 overflow-auto rounded-lg border border-line"><table className="w-full text-left text-[11px]"><thead className="sticky top-0 bg-subtle text-muted"><tr><th className="px-2 py-2">#</th><th className="px-2 py-2">Vence</th><th className="px-2 py-2 text-right">Cuota</th></tr></thead><tbody>{quote.schedule.map((row) => <tr key={row.sequence} className="border-t border-line"><td className="px-2 py-2">{row.sequence}</td><td className="px-2 py-2">{new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${row.dueDate}T00:00:00.000Z`))}</td><td className="px-2 py-2 text-right font-semibold tabular-nums">{currency(row.amount)}</td></tr>)}</tbody></table></div></details>
        </div> : <p className="p-5 text-xs leading-5 text-muted">{quoteResult.error || "Escribe el precio del equipo para calcular la cuota y el monto total."}</p>}
      </section>
      {step === 3 && <div className="rounded-xl border border-line bg-surface p-4"><p className="mb-3 text-xs leading-5 text-muted">Al guardar, se conserva la cotización y su cronograma para la evaluación.</p><SaveButton blocked={creditBlocked}/><Link href="/solicitudes" className="mt-3 inline-flex w-full items-center justify-center gap-2 py-2 text-xs font-semibold text-secondary"><ArrowLeft size={14}/>Volver a solicitudes</Link></div>}
    </aside>
  </form>;
}



