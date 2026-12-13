import type { getTenantAccess } from "@/lib/security/tenant-access";
import { LEVEL_ICONS, parseLevelTerms, type LevelIcon, type LevelTerms } from "./terms";

type Access = Extract<Awaited<ReturnType<typeof getTenantAccess>>, { ok: true }>;

export type LevelRow = {
  id: string; name: string; color: string; icon: LevelIcon; sortOrder: number;
  minDownPaymentPercent: string; maxCreditLimit: string; allowedTerms: number[] | null;
  requiredCompletedLoans: number; requiredOnTimePercent: string; perks: string[]; active: boolean;
};
export type LevelProgramSettings = {
  enabled: boolean; autoPromote: boolean; autoDemote: boolean;
  demoteOverdueInstallments: number; demoteOverdueDays: number; demoteCooldownDays: number; defaultLevelId: string | null;
};
export type LevelProgram = { settings: LevelProgramSettings; levels: LevelRow[] };

const iconSet = new Set<string>(LEVEL_ICONS);

export async function loadLevelProgram(access: Access): Promise<LevelProgram | null> {
  const tenantId = access.membership.tenant_id;
  const [settings, levels] = await Promise.all([
    access.supabase.from("level_program_settings").select("enabled,auto_promote,auto_demote,demote_overdue_installments,demote_overdue_days,demote_cooldown_days,default_level_id").eq("tenant_id", tenantId).maybeSingle(),
    access.supabase.from("customer_levels").select("id,name,color,icon,sort_order,min_down_payment_percent,max_credit_limit,allowed_terms,required_completed_loans,required_on_time_percent,perks,active").eq("tenant_id", tenantId).order("sort_order", { ascending: true }),
  ]);
  if (settings.error || levels.error) return null;
  // Aún sin programa creado (empresa nueva sin pasar por la migración): se muestra vacío.
  const s = settings.data;
  return {
    settings: {
      enabled: s?.enabled ?? false, autoPromote: s?.auto_promote ?? true, autoDemote: s?.auto_demote ?? true,
      demoteOverdueInstallments: s?.demote_overdue_installments ?? 2, demoteOverdueDays: s?.demote_overdue_days ?? 30,
      demoteCooldownDays: s?.demote_cooldown_days ?? 30, defaultLevelId: s?.default_level_id ?? null,
    },
    levels: (levels.data ?? []).filter((row) => iconSet.has(row.icon)).map((row) => ({
      id: row.id, name: row.name, color: row.color, icon: row.icon as LevelIcon, sortOrder: row.sort_order,
      minDownPaymentPercent: Number(row.min_down_payment_percent).toFixed(2), maxCreditLimit: Number(row.max_credit_limit).toFixed(2),
      allowedTerms: row.allowed_terms ?? null, requiredCompletedLoans: row.required_completed_loans,
      requiredOnTimePercent: Number(row.required_on_time_percent).toFixed(2), perks: row.perks ?? [], active: row.active,
    })),
  };
}

/** Condiciones de financiamiento del cliente (o del nivel inicial si todavía no existe). Null si no se pudo leer. */
export async function loadCustomerTerms(access: Access, customerId: string | null, salePrice?: string | null): Promise<LevelTerms | null> {
  const price = salePrice && /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(salePrice) && Number(salePrice) > 0 ? salePrice : null;
  const result = await access.supabase.rpc("customer_financing_terms", {
    p_tenant_id: access.membership.tenant_id, p_customer_id: customerId, p_sale_price: price,
  });
  if (!result || result.error) return null;
  const data = result.data;
  return parseLevelTerms(data);
}

export type LevelProfile = {
  programEnabled: boolean;
  terms?: LevelTerms;
  metrics?: { completedLoans: number; onTimePercent: number | null; overdueInstallments: number; maxDaysOverdue: number };
  manual?: boolean; autoPromote?: boolean; autoDemote?: boolean;
  next?: null | {
    level: { id: string; name: string; color: string; icon: LevelIcon };
    minDownPaymentPercent: string; creditLimit: string; requiredCompletedLoans: number; requiredOnTimePercent: string;
    progressPercent: number; pending: string[];
  };
  history?: { at: string; kind: string; from: string | null; to: string; reason: string; by: string }[];
};

export async function loadCustomerLevelProfile(access: Access, customerId: string): Promise<LevelProfile | null> {
  // Reevalúa antes de mostrar (promociones/bajas por pagos y mora); un fallo aquí no impide ver el perfil.
  await access.supabase.rpc("evaluate_customer_level", { p_tenant_id: access.membership.tenant_id, p_customer_id: customerId });
  const { data, error } = await access.supabase.rpc("customer_level_profile", { p_tenant_id: access.membership.tenant_id, p_customer_id: customerId });
  if (error || !data || typeof data !== "object") return null;
  const raw = data as Record<string, unknown>;
  if (raw.programEnabled !== true) return { programEnabled: false };
  const terms = parseLevelTerms(raw.terms);
  if (!terms || !terms.programEnabled) return { programEnabled: false };
  const next = raw.next as LevelProfile["next"];
  return {
    programEnabled: true, terms,
    metrics: raw.metrics as LevelProfile["metrics"],
    manual: raw.manual === true, autoPromote: raw.autoPromote === true, autoDemote: raw.autoDemote === true,
    next: next && iconSet.has(next.level?.icon) ? next : null,
    history: Array.isArray(raw.history) ? (raw.history as NonNullable<LevelProfile["history"]>) : [],
  };
}

export type LevelStats = {
  enabled: boolean;
  levels?: { id: string; name: string; color: string; icon: LevelIcon; active: boolean; customers: number; financedCapital: string;
    activeLoans: number; completedLoans: number; overdueCustomers: number; overdueBalance: string; delinquencyRate: number;
    onTimePercent: number | null; evaluatedInstallments: number; lateInstallments: number }[];
  promotions30?: number; demotions30?: number; manual30?: number; completedLoans?: number;
  recent?: { at: string; kind: string; from: string | null; to: string; customer: string }[];
};

export async function loadLevelStats(access: Access): Promise<LevelStats | null> {
  const { data, error } = await access.supabase.rpc("tenant_level_stats", { p_tenant_id: access.membership.tenant_id });
  if (error || !data || typeof data !== "object") return null;
  return data as LevelStats;
}
