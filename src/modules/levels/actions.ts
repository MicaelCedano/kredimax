"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { securityKeyState } from "@/modules/security-keys/catalog";
import { LEVEL_ICONS, LEVEL_TERM_CHOICES } from "./terms";

export type LevelActionState = { state: string } | null;

const uuid = z.string().uuid();
const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const decimal = (max: number) => z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/).refine((v) => Number(v) <= max);

async function adminAccess() {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok) {
    if (access.reason === "unauthenticated") redirect("/login");
    return null;
  }
  return access;
}

const ERROR_STATES: Record<string, string> = {
  INVALID_LEVEL_NAME: "invalid", INVALID_LEVEL_COLOR: "invalid", INVALID_LEVEL_ICON: "invalid", INVALID_LEVEL_DOWN_PAYMENT: "invalid",
  INVALID_LEVEL_CREDIT_LIMIT: "invalid", INVALID_LEVEL_REQUIREMENTS: "invalid", INVALID_LEVEL_TERMS: "invalid",
  INVALID_LEVEL_SETTINGS: "invalid", INVALID_DEFAULT_LEVEL: "invalid-default", INVALID_LEVEL_ORDER: "invalid",
  LEVEL_NAME_TAKEN: "name-taken", LEVEL_IS_DEFAULT: "is-default", LAST_ACTIVE_LEVEL: "last-active", LEVEL_HAS_HISTORY: "has-history",
  LEVEL_NOT_FOUND: "not-found", CUSTOMER_NOT_FOUND: "customer-not-found", REASON_REQUIRED: "reason-required", FORBIDDEN: "forbidden",
};

function levelErrorState(message: string | undefined) {
  const required = securityKeyState({ message });
  if (required) return required;
  const key = Object.keys(ERROR_STATES).find((code) => message?.includes(code));
  return key ? ERROR_STATES[key] : "save-error";
}

function refresh() {
  revalidatePath("/configuracion/niveles");
  revalidatePath("/configuracion");
  revalidatePath("/clientes");
  revalidatePath("/solicitudes/nueva");
  revalidatePath("/");
}

const settingsSchema = z.object({
  enabled: z.boolean(), autoPromote: z.boolean(), autoDemote: z.boolean(),
  demoteInstallments: z.coerce.number().int().min(1).max(100),
  demoteDays: z.coerce.number().int().min(1).max(3650),
  cooldownDays: z.coerce.number().int().min(0).max(3650),
  defaultLevelId: uuid,
});

export async function saveLevelProgramSettings(_previous: LevelActionState, formData: FormData): Promise<LevelActionState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const parsed = settingsSchema.safeParse({
    enabled: formData.get("enabled") === "on", autoPromote: formData.get("autoPromote") === "on", autoDemote: formData.get("autoDemote") === "on",
    demoteInstallments: text(formData, "demoteInstallments"), demoteDays: text(formData, "demoteDays"),
    cooldownDays: text(formData, "cooldownDays"), defaultLevelId: text(formData, "defaultLevelId"),
  });
  if (!parsed.success) return { state: "invalid" };
  const { error } = await access.supabase.rpc("save_level_program_settings", {
    p_tenant_id: access.membership.tenant_id, p_enabled: parsed.data.enabled, p_auto_promote: parsed.data.autoPromote, p_auto_demote: parsed.data.autoDemote,
    p_demote_installments: parsed.data.demoteInstallments, p_demote_days: parsed.data.demoteDays, p_cooldown_days: parsed.data.cooldownDays,
    p_default_level_id: parsed.data.defaultLevelId,
  });
  if (error) return { state: levelErrorState(error.message) };
  refresh();
  redirect("/configuracion/niveles?estado=programa-guardado");
}

const levelSchema = z.object({
  levelId: z.union([uuid, z.literal("")]),
  name: z.string().trim().min(2).max(40),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  icon: z.enum(LEVEL_ICONS),
  minDown: decimal(100), maxCredit: decimal(999999999999),
  requiredCompleted: z.coerce.number().int().min(0).max(1000),
  requiredOnTime: decimal(100),
  terms: z.array(z.coerce.number().refine((term) => (LEVEL_TERM_CHOICES as readonly number[]).includes(term))),
  perks: z.array(z.string().trim().min(1).max(120)).max(8),
  active: z.boolean(),
});

function parseLevelForm(formData: FormData) {
  return levelSchema.safeParse({
    levelId: text(formData, "levelId"), name: text(formData, "name"), color: text(formData, "color"), icon: text(formData, "icon"),
    minDown: text(formData, "minDownPaymentPercent"), maxCredit: text(formData, "maxCreditLimit"),
    requiredCompleted: text(formData, "requiredCompletedLoans") || "0", requiredOnTime: text(formData, "requiredOnTimePercent") || "0",
    terms: formData.getAll("allowedTerms").map(String),
    perks: text(formData, "perks").split("\n").map((line) => line.trim()).filter(Boolean),
    active: formData.get("active") === "on",
  });
}

export async function saveCustomerLevel(_previous: LevelActionState, formData: FormData): Promise<LevelActionState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const parsed = parseLevelForm(formData);
  if (!parsed.success) return { state: "invalid" };
  const d = parsed.data;
  const { error } = await access.supabase.rpc("save_customer_level", {
    p_tenant_id: access.membership.tenant_id, p_level_id: d.levelId || null, p_name: d.name, p_color: d.color, p_icon: d.icon,
    p_min_down: d.minDown, p_max_credit: d.maxCredit,
    // Sin plazos marcados = todos los plazos que tenga habilitados la empresa.
    p_allowed_terms: d.terms.length ? d.terms : null,
    p_required_completed: d.requiredCompleted, p_required_on_time: d.requiredOnTime, p_perks: d.perks, p_active: d.active,
  });
  if (error) return { state: levelErrorState(error.message) };
  refresh();
  redirect(`/configuracion/niveles?estado=${d.levelId ? "nivel-guardado" : "nivel-creado"}`);
}

export async function reorderLevels(_previous: LevelActionState, formData: FormData): Promise<LevelActionState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const levelId = uuid.safeParse(text(formData, "levelId"));
  const direction = text(formData, "direction");
  if (!levelId.success || (direction !== "up" && direction !== "down")) return { state: "invalid" };
  const { data, error: readError } = await access.supabase.from("customer_levels").select("id").eq("tenant_id", access.membership.tenant_id).order("sort_order", { ascending: true });
  if (readError || !data) return { state: "save-error" };
  const ids = data.map((row) => row.id);
  const index = ids.indexOf(levelId.data);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= ids.length) return { state: "invalid" };
  [ids[index], ids[target]] = [ids[target], ids[index]];
  const { error } = await access.supabase.rpc("reorder_customer_levels", { p_tenant_id: access.membership.tenant_id, p_level_ids: ids });
  if (error) return { state: levelErrorState(error.message) };
  refresh();
  redirect("/configuracion/niveles?estado=orden-guardado");
}

export async function deleteCustomerLevel(_previous: LevelActionState, formData: FormData): Promise<LevelActionState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const levelId = uuid.safeParse(text(formData, "levelId"));
  if (!levelId.success) return { state: "invalid" };
  const { error } = await access.supabase.rpc("delete_customer_level", { p_tenant_id: access.membership.tenant_id, p_level_id: levelId.data });
  if (error) return { state: levelErrorState(error.message) };
  refresh();
  redirect("/configuracion/niveles?estado=nivel-eliminado");
}

export async function evaluateAllLevels(): Promise<LevelActionState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const { data, error } = await access.supabase.rpc("evaluate_tenant_levels", { p_tenant_id: access.membership.tenant_id });
  if (error) return { state: levelErrorState(error.message) };
  refresh();
  redirect(`/configuracion/niveles?estado=evaluados&cambios=${Number(data) || 0}`);
}

const assignSchema = z.object({ customerId: uuid, levelId: z.union([uuid, z.literal("")]), reason: z.string().trim().min(3).max(300) });

/** Asignación manual desde el perfil del cliente. `levelId` vacío = volver a la evaluación automática. */
export async function assignCustomerLevel(_previous: LevelActionState, formData: FormData): Promise<LevelActionState> {
  const access = await adminAccess();
  if (!access) return { state: "forbidden" };
  const parsed = assignSchema.safeParse({ customerId: text(formData, "customerId"), levelId: text(formData, "levelId"), reason: text(formData, "reason") });
  if (!parsed.success) return { state: parsed.error.issues.some((issue) => issue.path[0] === "reason") ? "reason-required" : "invalid" };
  const { error } = await access.supabase.rpc("assign_customer_level", {
    p_tenant_id: access.membership.tenant_id, p_customer_id: parsed.data.customerId, p_level_id: parsed.data.levelId || null, p_reason: parsed.data.reason,
  });
  if (error) return { state: levelErrorState(error.message) };
  refresh();
  revalidatePath(`/clientes/${parsed.data.customerId}`);
  redirect(`/clientes/${parsed.data.customerId}?nivel=actualizado`);
}
