import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";

const TOKEN_KEY = "kredimax.cliente.token";
const BASE: string = ((Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? "https://kredimax.com.do").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string) { super(message); }
}

export type Installment = { sequence: number; dueDate: string; due: number; paid: number; remaining: number; state: "paid" | "overdue" | "pending" | "partial" };
export type Loan = { id: string; status: string; device: string; contractNumber: string | null; installments: Installment[]; total: number; paid: number; remaining: number; paidCount: number; installmentCount: number };
export type Payment = { id: string; amount: number; receivedAt: string; method: string; receipt: string | null };
export type Level = {
  name: string; color: string; icon: string; creditLimit: number; usedCredit: number; availableCredit: number;
  minDownPaymentPercent: number; allowedTerms: number[]; perks: string[]; completedLoans: number; onTimePercent: number | null; overdueInstallments: number;
  next: null | { name: string; color: string; creditLimit: number; minDownPaymentPercent: number; progressPercent: number; pending: string[] };
};
export type Profile = { name: string; cedula: string; phone: string | null; address: string | null; seller: string | null; since: string; level: Level | null };
export type Pay = { whatsapp: string; display: string; url: string; message: string };
export type Summary = {
  profile: Profile | null; pay: Pay;
  name: string; loans: Loan[]; payments: Payment[]; remaining: number; lateFees: number;
  overdueAmount: number; overdueCount: number; next: { dueDate: string; amount: number } | null;
};

export const getToken = () => SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
export const saveToken = (token: string) => SecureStore.setItemAsync(TOKEN_KEY, token);
export const clearToken = () => SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);

async function call<T>(path: string, init: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${BASE}${path}`, {
      method: init.method ?? "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError((data as { error?: string }).error ?? "No se pudo completar la acción.", response.status, (data as { reason?: string }).reason);
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("Sin conexión. Revisa tu internet e inténtalo otra vez.", 0);
  } finally { clearTimeout(timer); }
}

export async function login(cedula: string, password: string) {
  const data = await call<{ token: string; mustChange: boolean }>("/api/cliente/login", { method: "POST", body: { cedula, password } });
  await saveToken(data.token);
  return data;
}
export async function changePassword(current: string, next: string) {
  await call("/api/cliente/clave", { method: "POST", body: { current, next }, token: await getToken() });
}
export async function loadSummary() { return call<Summary>("/api/cliente/resumen", { token: await getToken() }); }
export async function logout() {
  const token = await getToken();
  await clearToken();
  if (token) await call("/api/cliente/salir", { method: "POST", token }).catch(() => undefined);
}

/** Pide un enlace corto y firmado del recibo (PDF) para abrirlo en el navegador del teléfono. */
export async function receiptLink(paymentId: string) {
  return (await call<{ url: string }>(`/api/cliente/recibos/${paymentId}/enlace`, { method: "POST", token: await getToken() })).url;
}
