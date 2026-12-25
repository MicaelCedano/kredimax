import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { categoryLabel, PRODUCT_CATEGORIES, STORAGE_CHOICES, storageLabel } from "@/modules/catalog/categories";
import { setModelVisibility, storeProductModel } from "@/modules/catalog/models.server";
import { loadAllPages } from "@/lib/pagination/load-all-pages";

export const runtime = "nodejs";
const forbidden = "Tu usuario necesita permiso para administrar la configuración.";
type ModelRow = { id: string; category: string; brand: string; model: string; active: boolean; storage_options: number[] | null };

/** Catálogo de modelos, como /catalogo en la web. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "settings.manage");
  if (!access.ok) return mobileAccessError(access.reason, forbidden);
  try {
    const rows = await loadAllPages<ModelRow>(async (from, to) => await access.supabase.from("product_models").select("id,category,brand,model,active,storage_options").eq("tenant_id", access.membership.tenant_id)
      .order("category").order("brand").order("sort_order", { ascending: false }).order("model").order("id").range(from, to));
    return mobileJson({
      categories: PRODUCT_CATEGORIES.map(({ value, label }) => ({ value, label })), storage: STORAGE_CHOICES.map((value) => ({ value, label: storageLabel(value) })),
      items: rows.map((row) => ({ id: row.id, category: row.category, categoryLabel: categoryLabel(row.category), brand: row.brand, model: row.model, active: row.active, storage: row.storage_options ?? [] })),
    });
  } catch { return mobileJson({ error: "No se pudo cargar el catálogo." }, 503); }
}

/** Agrega un modelo o guarda los cambios de uno (con `id`). */
export async function POST(request: Request) {
  const access = await getMobileAccess(request, "settings.manage");
  if (!access.ok) return mobileAccessError(access.reason, forbidden);
  const state = await storeProductModel(access, await request.json().catch(() => null));
  if (state === "saved") return mobileJson({ ok: true });
  const [message, status] = state === "duplicate" ? ["Ese modelo ya existe en esa categoría.", 409] as const : state === "invalid" ? ["Completa categoría, marca y modelo.", 400] as const : ["No se pudo guardar. Intenta de nuevo.", 503] as const;
  return mobileJson({ error: message }, status);
}

/** Oculta o muestra un modelo en la solicitud. */
export async function PATCH(request: Request) {
  const access = await getMobileAccess(request, "settings.manage");
  if (!access.ok) return mobileAccessError(access.reason, forbidden);
  const body = await request.json().catch(() => null) as { id?: unknown; active?: unknown } | null;
  if (typeof body?.active !== "boolean" || !await setModelVisibility(access, body.id, body.active)) return mobileJson({ error: "No se pudo guardar. Intenta de nuevo." }, 400);
  return mobileJson({ ok: true });
}
