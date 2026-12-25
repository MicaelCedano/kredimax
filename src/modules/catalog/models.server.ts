import { z } from "zod";
import type { getTenantAccess } from "@/lib/security/tenant-access";
import { PRODUCT_CATEGORY_VALUES, STORAGE_CHOICES } from "@/modules/catalog/categories";

// Escritura del catálogo. Compartido por la web (server actions) y la app (/api/movil/catalogo).
type Access = Extract<Awaited<ReturnType<typeof getTenantAccess>>, { ok: true }>;
const modelSchema = z.object({
  id: z.string().uuid().nullable(),
  category: z.enum(PRODUCT_CATEGORY_VALUES),
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  storage: z.array(z.number()).max(50),
});

export async function storeProductModel(access: Access, input: unknown): Promise<"saved" | "duplicate" | "invalid" | "error"> {
  const parsed = modelSchema.safeParse(input);
  if (!parsed.success) return "invalid";
  const { id, storage, ...fields } = parsed.data;
  const tenantId = access.membership.tenant_id;
  const chosen = new Set(storage);
  const row = { ...fields, storage_options: fields.category === "phone" ? STORAGE_CHOICES.filter((gb) => chosen.has(gb)) : [], updated_at: new Date().toISOString() };
  // A new model goes on top of its brand's list; a brand with no models yet starts at 0.
  const newOrder = id ? null : await access.supabase.from("product_models").select("sort_order").eq("tenant_id", tenantId)
    .eq("category", fields.category).eq("brand", fields.brand).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = id
    ? await access.supabase.from("product_models").update(row).eq("tenant_id", tenantId).eq("id", id).select("id")
    : await access.supabase.from("product_models").insert({ ...row, tenant_id: tenantId, sort_order: (newOrder?.data?.sort_order ?? -1) + 1 }).select("id");
  if (error?.code === "23505") return "duplicate";
  return error || !data?.length ? "error" : "saved";
}

export async function setModelVisibility(access: Access, id: unknown, active: boolean) {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return false;
  const { data, error } = await access.supabase.from("product_models").update({ active, updated_at: new Date().toISOString() })
    .eq("tenant_id", access.membership.tenant_id).eq("id", parsed.data).select("id");
  return !error && Boolean(data?.length);
}
