import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { LEVEL_ICONS, parseLevelTerms, type LevelIcon } from "@/modules/levels/terms";

export type PortalLevel = {
  name: string; color: string; icon: LevelIcon; creditLimit: number; usedCredit: number; availableCredit: number;
  minDownPaymentPercent: number; allowedTerms: number[]; perks: string[];
  completedLoans: number; onTimePercent: number | null; overdueInstallments: number;
  next: null | { name: string; color: string; creditLimit: number; minDownPaymentPercent: number; progressPercent: number; pending: string[] };
};
export type PortalProfile = {
  name: string; cedula: string; phone: string | null; address: string | null; seller: string | null; since: string;
  level: PortalLevel | null;
};

const iconSet = new Set<string>(LEVEL_ICONS);

export function formatCedula(digits: string) {
  const d = digits.replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 10)}-${d.slice(10)}` : digits;
}

/** Perfil del cliente: datos propios + nivel del programa. El nivel falla en silencio (la app sigue sin esa tarjeta). */
export async function loadPortalProfile(customerId: string): Promise<PortalProfile | null> {
  const admin = createSupabaseAdminClient();
  const [{ data: customer, error }, levelResult] = await Promise.all([
    admin.from("customers").select("full_name,identity_number,phone,address,created_by_name,created_at").eq("id", customerId).maybeSingle(),
    admin.rpc("portal_level_profile", { p_customer_id: customerId }),
  ]);
  if (error || !customer) return null;

  let level: PortalLevel | null = null;
  const raw = levelResult.error ? null : (levelResult.data as Record<string, unknown> | null);
  const terms = raw ? parseLevelTerms(raw.terms) : null;
  if (raw && terms && terms.programEnabled) {
    const metrics = (raw.metrics ?? {}) as Record<string, unknown>;
    const next = raw.next as null | { level?: { name?: string; color?: string; icon?: string }; creditLimit?: string; minDownPaymentPercent?: string; progressPercent?: number; pending?: string[] };
    level = {
      name: terms.level.name, color: terms.level.color, icon: terms.level.icon,
      creditLimit: Number(terms.creditLimit), usedCredit: Number(terms.usedCredit), availableCredit: Number(terms.availableCredit),
      minDownPaymentPercent: Number(terms.minDownPaymentPercent), allowedTerms: terms.allowedTerms, perks: terms.perks,
      completedLoans: Number(metrics.completedLoans ?? 0),
      onTimePercent: metrics.onTimePercent === null || metrics.onTimePercent === undefined ? null : Number(metrics.onTimePercent),
      overdueInstallments: Number(metrics.overdueInstallments ?? 0),
      next: next?.level?.name && next.level.icon && iconSet.has(next.level.icon) ? {
        name: next.level.name, color: next.level.color ?? "#999999", creditLimit: Number(next.creditLimit ?? 0),
        minDownPaymentPercent: Number(next.minDownPaymentPercent ?? 0), progressPercent: Number(next.progressPercent ?? 0), pending: next.pending ?? [],
      } : null,
    };
  }
  return {
    name: customer.full_name, cedula: formatCedula(customer.identity_number ?? ""), phone: customer.phone, address: customer.address,
    seller: customer.created_by_name, since: customer.created_at, level,
  };
}
