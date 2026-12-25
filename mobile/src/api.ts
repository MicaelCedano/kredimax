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
export async function bootstrap() { session = await loadSession(); serverUrl = await loadServerUrl(); return { session, serverUrl }; }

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
};
export type ApplicationBoard = {
  items: ApplicationSummary[]; pendingCount: number; history: ApplicationSummary[]; historyCount: number; historyPage: number; historyPages: number;
  isAdmin: boolean; sellers: { id: string; name: string }[];
};
export type ScheduleRow = { sequence: number; dueDate: string; amount: string; principal: string; interest: string; legalExpenses: string; proposedAdjustment: string };
export type ApplicationDetail = {
  id: string; status: string; createdAt: string; sellerName: string | null; reviewNotes: string | null;
  canReview: boolean; needsChargeReview: boolean; webOnlyReason: string | null;
  customer: { name: string; identityNumber: string | null; phone: string | null; address: string | null; workAddress: string | null; employer: string | null; monthlyIncome: string | number | null; socialMedia: string | null; homeLocation: string | null; referenceText: string | null };
  device: { brand: string | null; model: string | null; condition: string | null; imei: string | null; serialNumber: string | null; inventoryBranch: string | null };
  income: { label: string; documents: { label: string; state: string }[] } | null;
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

/** Para mostrar un documento con <Image>: dirección y cabeceras con la sesión actual. */
export function documentImageSource(applicationId: string, docId: string) {
  return { uri: `${serverUrl}/api/movil/solicitudes/${applicationId}/documentos/${docId}`, headers: { Authorization: `Bearer ${session?.accessToken ?? ""}`, "X-Kredimax-Tenant": session?.tenantId ?? "" } };
}

export type EarningsSeries = { today: string; hourNow: number; hours: { h: number; profit: number }[]; days: { d: string; profit: number }[] };
export type LevelStats = {
  enabled: boolean;
  levels?: { id: string; name: string; color: string; icon: string; active: boolean; customers: number; financedCapital: string; activeLoans: number; completedLoans: number; overdueCustomers: number; delinquencyRate: number; onTimePercent: number | null }[];
  promotions30?: number; demotions30?: number; completedLoans?: number;
  recent?: { at: string; kind: string; from: string | null; to: string; customer: string }[];
};
export type Summary = {
  company: string; branch: string; applications: number; downPayments: number; installmentPayments: number; levelStats: LevelStats | null;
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
