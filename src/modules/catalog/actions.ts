"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { PRODUCT_CATEGORY_VALUES, STORAGE_CHOICES } from "@/modules/catalog/categories";

export type CatalogActionState = { state: "idle" | "saved" | "duplicate" | "invalid" | "error" | "forbidden" };

const modelSchema = z.object({
  category: z.enum(PRODUCT_CATEGORY_VALUES),
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
});
const text = (formData: FormData, key: string) => { const v = formData.get(key); return typeof v === "string" ? v : ""; };

export async function saveProductModel(_previous: CatalogActionState, formData: FormData): Promise<CatalogActionState> {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok) { if (access.reason === "unauthenticated") redirect("/login"); return { state: "forbidden" }; }
  const parsed = modelSchema.safeParse({ category: text(formData, "category"), brand: text(formData, "brand"), model: text(formData, "model") });
  if (!parsed.success) return { state: "invalid" };
  const id = z.string().uuid().safeParse(text(formData, "id"));
  const chosen = new Set(formData.getAll("storage").map(Number));
  const storage = parsed.data.category === "phone" ? STORAGE_CHOICES.filter((gb) => chosen.has(gb)) : [];
  const row = { ...parsed.data, storage_options: storage, updated_at: new Date().toISOString() };
  // A new model goes on top of its brand's list; a brand with no models yet starts at 0.
  const newOrder = id.success ? null : await access.supabase.from("product_models").select("sort_order").eq("tenant_id", access.membership.tenant_id)
    .eq("category", parsed.data.category).eq("brand", parsed.data.brand).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { error } = id.success
    ? await access.supabase.from("product_models").update(row).eq("tenant_id", access.membership.tenant_id).eq("id", id.data)
    : await access.supabase.from("product_models").insert({ ...row, tenant_id: access.membership.tenant_id, sort_order: (newOrder?.data?.sort_order ?? -1) + 1 });
  if (error?.code === "23505") return { state: "duplicate" };
  if (error) return { state: "error" };
  revalidatePath("/catalogo"); revalidatePath("/solicitudes/nueva");
  return { state: "saved" };
}

export async function setProductModelActive(formData: FormData) {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok) redirect("/login");
  const id = z.string().uuid().safeParse(text(formData, "id"));
  if (!id.success) return;
  await access.supabase.from("product_models").update({ active: text(formData, "active") === "true", updated_at: new Date().toISOString() })
    .eq("tenant_id", access.membership.tenant_id).eq("id", id.data);
  revalidatePath("/catalogo"); revalidatePath("/solicitudes/nueva");
}
