"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMemberAccess } from "@/lib/security/tenant-access";
import { securityKeyState } from "@/modules/security-keys/catalog";
import { parseCashHours } from "./hours";

export type CashHoursState = { state: string; until?: string } | null;

async function adminAccess() {
  const access = await getMemberAccess();
  return access.ok && access.membership.role === "tenant_admin" ? access : null;
}
function failure(error: { message: string }): CashHoursState {
  const known = ["FORBIDDEN", "MEMBER_NOT_FOUND", "NOT_LIMITED", "EXTENSION_NOT_ACTIVE"].find((code) => error.message.includes(code));
  return { state: securityKeyState(error) ?? known?.toLowerCase().replaceAll("_", "-") ?? "save-error" };
}
function refresh() {
  for (const path of ["/cajas", "/cajas/horarios", "/usuarios"]) revalidatePath(path);
}

export async function saveCashHours(_previous: CashHoursState, form: FormData): Promise<CashHoursState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const userId = z.uuid().safeParse(form.get("userId"));
  const hours = parseCashHours(form.get("cashHours"));
  if (!userId.success || !hours) return { state: "invalid-hours" };
  const { error } = await access.supabase.rpc("save_cash_hours", { p_tenant_id: access.membership.tenant_id, p_user_id: userId.data, p_hours: hours });
  if (error) return failure(error);
  refresh();
  return { state: "saved" };
}

export async function grantCashExtension(_previous: CashHoursState, form: FormData): Promise<CashHoursState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const parsed = z.object({ userId: z.uuid(), minutes: z.coerce.number().int().min(15).max(240), reason: z.string().trim().max(200) })
    .safeParse({ userId: form.get("userId"), minutes: form.get("minutes"), reason: form.get("reason") ?? "" });
  if (!parsed.success) return { state: "invalid" };
  const { data, error } = await access.supabase.rpc("grant_cash_extension", {
    p_tenant_id: access.membership.tenant_id, p_user_id: parsed.data.userId, p_minutes: parsed.data.minutes, p_reason: parsed.data.reason || null,
  });
  if (error) return failure(error);
  refresh();
  return { state: "granted", until: String(data) };
}

export async function cancelCashExtension(_previous: CashHoursState, form: FormData): Promise<CashHoursState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const id = z.uuid().safeParse(form.get("extensionId"));
  if (!id.success) return { state: "invalid" };
  const { error } = await access.supabase.rpc("cancel_cash_extension", { p_tenant_id: access.membership.tenant_id, p_extension_id: id.data });
  if (error) return failure(error);
  refresh();
  return { state: "cancelled" };
}
