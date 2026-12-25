import type { NoticeTemplate, NoticeVars } from "./notices";
import { clearSession, loadServerUrl, loadSession, saveSession, type Session } from "./storage";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string) { super(message); }
}

let session: Session | null = null;
let serverUrl = "";
let onExpired: () => void = () => undefined;
let refreshing: Promise<boolean> | null = null;

export function configureApi(options: { session: Session | null; serverUrl: string; onExpired: () => void }) {
  session = options.session; serverUrl = options.serverUrl; onExpired = options.onExpired;
}
export function setServerUrl(url: string) { serverUrl = url; }
export const webUrl = (path: string) => `${serverUrl}${path}`;
/**
 * Carga la sesión guardada si aún no está en memoria. La app, el widget y los avisos comparten este módulo:
 * volver a leerla mientras otro la renueva traería la llave anterior, ya usada, y cerraría la sesión.
 */
export async function bootstrap() {
  if (!session) { const stored = await loadSession(); session ??= stored; }
  if (!serverUrl) { const stored = await loadServerUrl(); serverUrl ||= stored; }
  return { session, serverUrl };
}

async function raw(path: string, init: { method?: string; body?: unknown; token?: string | null; tenant?: string | null }) {
  if (!serverUrl) throw new ApiError("Escribe la dirección del servidor.", 0);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${serverUrl}${path}`, {
      method: init.method ?? "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        ...(init.tenant ? { "X-Kredimax-Tenant": init.tenant } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError((data as { error?: string }).error ?? "No se pudo completar la acción.", response.status, (data as { reason?: string }).reason);
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("Sin conexión con el servidor. Revisa tu internet e inténtalo otra vez.", 0);
  } finally { clearTimeout(timer); }
}

async function refresh(): Promise<boolean> {
  if (!session) return false;
  refreshing ??= (async () => {
    try {
      const data = await raw("/api/movil/refresh", { method: "POST", body: { refreshToken: session!.refreshToken } }) as { accessToken: string; refreshToken: string };
      session = { ...session!, accessToken: data.accessToken, refreshToken: data.refreshToken };
      await saveSession(session);
      return true;
    } catch (error) {
      // Solo se cierra la sesión si el servidor la rechazó; un corte de internet no debe sacar al usuario.
      if (error instanceof ApiError && error.status === 401) { session = null; await clearSession(); onExpired(); }
      return false;
    } finally { refreshing = null; }
  })();
  return refreshing;
}

async function authed<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!session) throw new ApiError("Inicia sesión.", 401);
  try {
    return await raw(path, { ...init, token: session.accessToken, tenant: session.tenantId }) as T;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && await refresh() && session) {
      return await raw(path, { ...init, token: session.accessToken, tenant: session.tenantId }) as T;
    }
    throw error;
  }
}

export async function login(email: string, password: string): Promise<Session> {
  const data = await raw("/api/movil/login", { method: "POST", body: { email, password } }) as Session;
  session = { accessToken: data.accessToken, refreshToken: data.refreshToken, tenantId: data.tenantId, name: data.name, role: data.role };
  await saveSession(session);
  return session;
}
export async function logout(pushToken?: string | null) {
  if (pushToken && session) await authed("/api/movil/push-token", { method: "DELETE", body: { token: pushToken } }).catch(() => undefined);
  session = null; await clearSession();
}
export const registerPushToken = (token: string) => authed<{ ok: true }>("/api/movil/push-token", { method: "POST", body: { token } });

export type ApplicationSummary = {
  id: string; status: string; createdAt: string; sellerName: string | null; customerName: string; device: string;
  salePrice: string | null; installment: string | null; frequency: string | null; installmentCount: number | null;
  variableInstallments?: boolean; adjustmentRequiresApproval?: boolean;
  /** Cliente sin financiamientos anteriores. */
  newCustomer?: boolean;
};
export type ApplicationBoard = {
  items: ApplicationSummary[]; pendingCount: number; history: ApplicationSummary[]; historyCount: number; historyPage: number; historyPages: number;
  isAdmin: boolean; sellers: { id: string; name: string }[];
};
export type ScheduleRow = { sequence: number; dueDate: string; amount: string; principal: string; interest: string; legalExpenses: string; proposedAdjustment: string };
export type ApplicationDetail = {
  id: string; status: string; createdAt: string; sellerName: string | null; reviewNotes: string | null;
  canReview: boolean; needsChargeReview: boolean; webOnlyReason: string | null;
  customer: { id?: string; isNew?: boolean; name: string; identityNumber: string | null; phone: string | null; address: string | null; workAddress: string | null; employer: string | null; monthlyIncome: string | number | null; socialMedia: string | null; homeLocation: string | null; referenceText: string | null };
  device: { brand: string | null; model: string | null; condition: string | null; imei: string | null; serialNumber: string | null; inventoryBranch: string | null };
  income: { label: string; documents: { label: string; state: string; field?: string | null }[] } | null;
  documentConsentAt: string | null; additionalCharge: string | null; loan: { status: string; deliveredAt: string | null } | null; overdueInstallments: number;
  financing: {
    salePrice: string | null; downPayment: string | null; downPaymentPercent: string | null; principal: string | null; annualRatePercent: string | null; installment: string | null; frequency: string | null; installmentCount: number | null; termMonths: number | null; totalCustomerPays: string | null; firstInstallmentDate: string | null; finalDueDate: string | null; proposedAdjustment: string | null;
    baseInterest: string | null; legalExpenses: string | null; roundedUp: boolean; adjustmentRequired: boolean; isPreview: boolean; contractMissing: boolean; schedule: ScheduleRow[];
    recovery: { level: boolean; balanced: boolean; enabled: boolean; met: boolean; target: string; amount: string };
  };
  evaluation: null | {
    status: string; totalScore: number | null; riskLevel: string; riskLabel: string; monthlyPaymentCapacity: string; recommendedMaxSalePrice: string;
    recommendedDownPayment: string; recommendedTermMonths: number; missingFields: string[]; positiveDrivers: string[]; negativeDrivers: string[];
    comparison: null | { exceedsSalePriceLimit: boolean; exceedsMonthlyCapacity: boolean; monthlyEquivalentInstallment: string; capacityUtilizationPercent: number; requiresManualReview: boolean; alerts: string[]; recommendationText: string };
  };
  documents: { id: string; type: string; label: string; contentType: string | null; createdAt: string }[];
  events: { id: string; type: string; fromStatus: string | null; toStatus: string | null; notes: string | null; createdAt: string }[];
};
export type ReviewPayload = { decision: "approved" | "rejected" | "documents_requested"; notes: string; additionalChargeCategory?: string; additionalChargeBasis?: string; additionalChargeAttested?: boolean };

export const fetchApplications = () => authed<{ items: ApplicationSummary[] }>("/api/movil/solicitudes").then((data) => data.items);
export const fetchBoard = (page: number, seller: string) => authed<ApplicationBoard>(`/api/movil/solicitudes?vista=completa&pagina=${page}${seller ? `&vendedor=${seller}` : ""}`);
export const fetchApplication = (id: string) => authed<ApplicationDetail>(`/api/movil/solicitudes/${id}`);
export const reviewApplication = (id: string, payload: ReviewPayload) => authed<{ ok: true }>(`/api/movil/solicitudes/${id}/revision`, { method: "POST", body: payload });

export type Earnings = { invested: number; accrued?: number; todayProfit: number; periodProfit: number; periodDays: number; days: { d: string; profit: number }[]; updatedAt: string };
export const fetchEarnings = () => authed<Earnings>("/api/movil/ganancias");

/** Para mostrar o descargar un archivo privado: dirección y cabeceras con la sesión actual. */
const fileSource = (path: string) => ({ uri: `${serverUrl}${path}`, headers: { Authorization: `Bearer ${session?.accessToken ?? ""}`, "X-Kredimax-Tenant": session?.tenantId ?? "" } });
export type FileSource = ReturnType<typeof fileSource>;
export const documentImageSource = (applicationId: string, docId: string) => fileSource(`/api/movil/solicitudes/${applicationId}/documentos/${docId}`);
export const businessDocumentSource = (applicationId: string, field: string) => fileSource(`/api/movil/solicitudes/${applicationId}/negocio/${field}`);
export const customerPhotoSource = (customerId: string, version: string) => fileSource(`/api/movil/clientes/${customerId}/foto?v=${encodeURIComponent(version)}`);
/** Descarga con la sesión actual; si venció, la renueva y lo intenta una vez más. */
export async function withFreshSession<T>(source: () => FileSource, run: (source: FileSource) => Promise<T>): Promise<T> {
  try { return await run(source()); }
  catch (error) { if (await refresh()) return run(source()); throw error; }
}

export type Seller = { id: string; name: string };
export type CustomerSummary = {
  id: string; name: string; identityNumber: string | null; phone: string | null; employer: string | null; responsible: string; photoVersion: string | null;
  score: number | null; riskLevel: string; riskLabel: string; maxPrice: string | null;
};
export type CustomerPage = { count: number; page: number; pages: number; portfolio: string; userId: string; sellers: Seller[]; items: CustomerSummary[] };
/** `portfolio` undefined: la cartera que la web muestra por defecto según el rol. */
export const fetchCustomers = (search: string, portfolio: string | undefined, page: number) =>
  authed<CustomerPage>(`/api/movil/clientes?pagina=${page}&q=${encodeURIComponent(search)}${portfolio === undefined ? "" : `&cartera=${portfolio}`}`);

export type LevelRef = { id: string; name: string; color: string; icon: string };
export type CustomerFile = {
  id: string; name: string; identityNumber: string | null; photoVersion: string | null; responsible: string; phone: string | null; email: string | null; socialMedia: string | null;
  address: string | null; sector: string | null; homeReference: string | null; homeLocation: string | null; workAddress: string | null; job: string | null;
  monthlyIncome: string | null; verifiedMonthlyIncome: string | null; reference: string; createdAt: string;
  evaluation: {
    status: string; totalScore: number | null; riskLevel: string; riskLabel: string; verificationState: string; evaluatedAt: string | null; algorithmVersion: string;
    monthlyPaymentCapacity: string; maxDebtToIncomePercent: string; recommendedMaxPrincipal: string; recommendedMaxSalePrice: string; recommendedDownPayment: string; downPaymentPercent: string; recommendedTermMonths: number;
    missingFields: string[]; positiveDrivers: string[]; negativeDrivers: string[];
    factors: { key: string; label: string; score: number; maxScore: number; status: "positive" | "neutral" | "warning" | "critical"; summary: string }[];
  };
  history: { activeLoans: number; balance: string; paid: number; overdue: number; daysPastDue: number; completed: number; declaredDebts: string | null; verifiedDebts: string | null };
  level: null | {
    terms: { level: LevelRef; minDownPaymentPercent: string; creditLimit: string; usedCredit: string; availableCredit: string; allowedTerms: number[]; perks: string[] };
    metrics?: { completedLoans: number; onTimePercent: number | null; overdueInstallments: number };
    manual?: boolean; autoPromote?: boolean;
    next?: null | { level: LevelRef; minDownPaymentPercent: string; creditLimit: string; requiredCompletedLoans: number; requiredOnTimePercent: string; progressPercent: number; pending: string[] };
  };
  collections: null | {
    balance: string;
    promises: { id: string; amount: string; paidAmount: string; date: string; note: string | null; status: string; statusLabel: string; by: string; createdAt: string }[];
    activities: { id: string; kind: string; note: string; followUpDate: string | null; closed: boolean; by: string; createdAt: string }[];
  };
};
export const fetchCustomer = (id: string) => authed<CustomerFile>(`/api/movil/clientes/${id}`);

export type Collections = {
  canRecord: boolean; stats: { open: number; overdue: number; overdueBalance: string; lateFees: string };
  installments: { count: number; page: number; pages: number; items: { id: string; customerId: string; customerName: string; dueDate: string; due: string; paid: string; balance: string; lateFee: string | null; loanBalance: string | null; status: string }[] };
  payments: { count: number; page: number; pages: number; items: { id: string; customerName: string; amount: string; receivedAt: string; method: string; reference: string | null; reversed: boolean }[] };
};
export const fetchCollections = (page: number, paymentPage: number) => authed<Collections>(`/api/movil/cobros?pagina=${page}&pagos=${paymentPage}`);
export type CollectionAccount = {
  id: string; name: string; identity: string | null; phone: string | null; responsible: string; photoVersion: string | null; status: string; statusLabel: string;
  balance: string; overdueBalance: string; pendingInstallments: number; overdueInstallments: number; overdueDays: number; nextDueDate: string | null;
  promise: { status: string; label: string; amount: string; date: string } | null; followUpDate: string | null;
};
export type CollectionAccounts = { count: number; page: number; pages: number; userId: string; sellers: Seller[]; statuses: { value: string; label: string; count: number }[]; items: CollectionAccount[] };
export const fetchCollectionAccounts = (filter: { search: string; status: string; portfolio: string; page: number }) =>
  authed<CollectionAccounts>(`/api/movil/cobros/clientes?pagina=${filter.page}&q=${encodeURIComponent(filter.search)}&estado=${filter.status}&cartera=${filter.portfolio}`);

export type EarningsSeries = { today: string; hourNow: number; hours: { h: number; profit: number }[]; days: { d: string; profit: number }[] };
export type LevelStats = {
  enabled: boolean;
  levels?: { id: string; name: string; color: string; icon: string; active: boolean; customers: number; financedCapital: string; activeLoans: number; completedLoans: number; overdueCustomers: number; delinquencyRate: number; onTimePercent: number | null }[];
  promotions30?: number; demotions30?: number; completedLoans?: number;
  recent?: { at: string; kind: string; from: string | null; to: string; customer: string }[];
};
export type Summary = {
  company: string; branch: string; applications: number; pending?: { count: number; items: ApplicationSummary[] } | null; downPayments: number; installmentPayments: number; levelStats: LevelStats | null;
  earnings: EarningsSeries;
  invested: number; todayProfit: number; periodProfit: number; days: { d: string; profit: number }[];
  activeBalance: number; received: number; overdueBalance: number; collectionRate: number;
  customers: number; activeLoans: number; overdueInstallments: number;
  overdueClients: { total: number; one: number; two: number; threePlus: number };
  upcoming: { customer: string; device: string; dueDate: string; amount: number }[];
  recent: { title: string; detail: string; date: string; amount: number | null }[];
  updatedAt: string;
};
export const fetchSummary = () => authed<Summary>("/api/movil/resumen");

export type Quote = {
  today: string; frequency: "monthly" | "fortnightly"; downOptions: string[]; defaultDown: string; annualRatePercent: string; legalExpenses: string; incomePercent: number;
  termRates: { months: number; monthlyPercent: number }[]; installmentCap: string | null; error: string | null;
  first: { salePrice: string; downPayment: string; downPaymentPercent: string } | null;
  rows: { months: number; total: string; fits: boolean | null; groups: { first: number; last: number; amount: string }[]; schedule: { sequence: number; dueDate: string; amount: string }[] }[];
};
export const fetchQuote = (input: { price: string; down: string; downAmount: string; income: string; frequency: string }) =>
  authed<Quote>(`/api/movil/cotizador?precio=${encodeURIComponent(input.price)}&inicial=${encodeURIComponent(input.down)}&monto=${encodeURIComponent(input.downAmount)}&ingreso=${encodeURIComponent(input.income)}&frecuencia=${input.frequency}`);

export type LoanSummary = { id: string; customerId: string; customerName: string; contract: string; device: string; status: string; salePrice: string; principal: string; installmentCount: number; today: boolean };
export type LoanPage = { count: number; page: number; pages: number; items: LoanSummary[] };
export const fetchLoans = (page: number) => authed<LoanPage>(`/api/movil/financiamientos?pagina=${page}`);
export type NoticeContent = { templates: NoticeTemplate[]; vars: NoticeVars };
export type Loan = {
  id: string; customerId: string; status: string; contract: string; customer: { name: string; identity: string | null; phone: string | null };
  balance: string; lateFeeBalance: string | null; paidCount: number; progress: number;
  summary: { salePrice: string; downPayment: string; initialReceived: string; principal: string; scheduled: string; interest: string | null; legalExpenses: string | null; adjustment: string | null; applied: string; netReceived: string };
  installments: { id: string; sequence: number; dueDate: string; due: string; paid: string; balance: string; status: string; parts: { principal: string; interest: string; legalExpenses: string; adjustment: string } | null }[];
  lateFees: { id: string; sequence: number | null; assessedOn: string; base: string; percent: number; daysLate: number | null; amount: string; paid: string; waived: string; status: string }[];
  movements: { id: string; paymentId: string; at: string; label: string; amount: string; method: string; reference: string | null; status: string }[];
  canOpenReceipts: boolean; notice: NoticeContent | null;
};
export const fetchLoan = (id: string) => authed<Loan>(`/api/movil/financiamientos/${id}`);

export type ReceiptFilter = { q: string; status: string; type: string; method: string; from: string; to: string; customer: string; page: number };
export type ReceiptPage = {
  count: number; page: number; pages: number; summary: { registered: number; reversed: number; registeredAmount: string };
  items: { id: string; number: string | null; customerId: string; customerName: string; photoVersion: string | null; amount: string; receivedAt: string; type: string; method: string; contract: string; reference: string | null; reversed: boolean; hasEvidence: boolean }[];
};
export const fetchReceipts = (filter: ReceiptFilter) => authed<ReceiptPage>(`/api/movil/recibos?${Object.entries(filter).filter(([, value]) => value).map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`).join("&")}`);
export type Receipt = {
  id: string; number: string | null; loanId: string; canOpenLoan: boolean; customerId: string; customerName: string; identity: string | null; contract: string; type: string; amount: string; currency: string; receivedAt: string; method: string; reference: string | null;
  reversal: { at: string; reason: string } | null; lateFee: string | null;
  capital: { extra: string; savedInterest: string; before: string; after: string; installment: { before: string; after: string } | null } | null;
  allocations: { id: string; sequence: number | null; dueDate: string | null; amount: string }[];
  evidence: null | { error: true } | { error: false; label: string; createdAt: string };
};
export const fetchReceipt = (id: string) => authed<Receipt>(`/api/movil/recibos/${id}`);
export const receiptEvidenceSource = (id: string) => fileSource(`/api/movil/recibos/${id}/evidencia`);

export type SentNotice = { id: string; customerId: string; customerName: string; label: string; sentAt: string; sentBy: string; replyStatus: "replied" | "no_reply" | null; replyNote: string | null };
export type PendingNotice = { customerId: string; customerName: string; phone: string | null; kind: string; label: string; installmentId: string; loanId: string; dueDate: string; amount: string; daysLate: number; noticeId: string | null };
export type NoticeBoard = { upcomingDays: number; noReplyHours: number; templates: NoticeTemplate[]; vars: Record<string, NoticeVars>; pending: PendingNotice[]; sent: SentNotice[]; unanswered: SentNotice[] };
export const fetchNotices = () => authed<NoticeBoard>("/api/movil/avisos");
const postNotice = <T>(body: object) => authed<T>("/api/movil/avisos", { method: "POST", body });
export const noticeOpened = (input: { customerId: string; loanId: string | null; installmentId: string | null; eventKind: string | null; templateKey: string }) => postNotice<{ id: string }>({ action: "opened", ...input });
export const noticeSent = (noticeId: string) => postNotice({ action: "sent", noticeId });
export const noticeReply = (noticeId: string, status: "replied" | "no_reply", note: string) => postNotice({ action: "reply", noticeId, status, note });

export type CatalogModel = { id: string; category: string; categoryLabel: string; brand: string; model: string; active: boolean; storage: number[] };
export type Catalog = { categories: { value: string; label: string }[]; storage: { value: number; label: string }[]; items: CatalogModel[] };
export const fetchCatalog = () => authed<Catalog>("/api/movil/catalogo");
export const saveCatalogModel = (input: { id: string | null; category: string; brand: string; model: string; storage: number[] }) => authed("/api/movil/catalogo", { method: "POST", body: input });
export const setCatalogModelActive = (id: string, active: boolean) => authed("/api/movil/catalogo", { method: "PATCH", body: { id, active } });

export type Report = {
  from: string; to: string; today: string; customers: number; devices: number; applications: number; activeLoans: number; openReceivable: string; paymentsReceived: string; overdueInstallments: number; overdueBalance: string;
  reconciliation: null | { payments: number; expected: string; actual: string; difference: string; receipts: number; allocations: number; reversals: number; clean: boolean };
};
export const fetchReport = (from: string, to: string) => authed<Report>(`/api/movil/reportes?from=${from}&to=${to}`);
export const reportCsvSource = (from: string, to: string, format: "" | "payments" | "reconciliation") => fileSource(`/api/movil/reportes/csv?from=${from}&to=${to}${format ? `&format=${format}` : ""}`);

export type Profile = { email: string; name: string; role: string; company: string; legalName: string; branch: string };
export const fetchProfile = () => authed<Profile>("/api/movil/perfil");
export async function saveProfileName(name: string): Promise<Session | null> {
  const saved = await authed<{ name: string }>("/api/movil/perfil", { method: "PATCH", body: { name } });
  if (session) { session = { ...session, name: saved.name }; await saveSession(session); }
  return session;
}
export const changePassword = (input: { current: string; password: string; confirmation: string }) => authed("/api/movil/perfil", { method: "POST", body: input });
