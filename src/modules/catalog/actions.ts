"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { setModelVisibility, storeProductModel } from "@/modules/catalog/models.server";

export type CatalogActionState = { state: "idle" | "saved" | "duplicate" | "invalid" | "error" | "forbidden" };

const text = (formData: FormData, key: string) => { const v = formData.get(key); return typeof v === "string" ? v : ""; };

export async function saveProductModel(_previous: CatalogActionState, formData: FormData): Promise<CatalogActionState> {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok) { if (access.reason === "unauthenticated") redirect("/login"); return { state: "forbidden" }; }
  const state = await storeProductModel(access, {
    id: text(formData, "id") || null, category: text(formData, "category"), brand: text(formData, "brand"), model: text(formData, "model"),
    storage: formData.getAll("storage").map(Number),
  });
  if (state !== "saved") return { state };
  revalidatePath("/catalogo"); revalidatePath("/solicitudes/nueva");
  return { state: "saved" };
}

export async function setProductModelActive(formData: FormData) {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok) redirect("/login");
  await setModelVisibility(access, text(formData, "id"), text(formData, "active") === "true");
  revalidatePath("/catalogo"); revalidatePath("/solicitudes/nueva");
}
