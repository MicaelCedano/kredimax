import { redirect } from "next/navigation";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { CatalogManager, type CatalogRow } from "@/modules/catalog/catalog-manager";

export default async function CatalogPage() {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  const result = access.ok ? await access.supabase.from("product_models").select("id,category,brand,model,active,storage_options").eq("tenant_id", access.membership.tenant_id).order("category").order("sort_order", { ascending: false }).order("brand").order("model") : null;
  return <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px] lg:px-7">
    <h1 className="km-page-title mb-2">Catálogo de modelos</h1>
    <p className="mb-6 max-w-3xl text-sm leading-6 text-muted">Crea aquí los modelos de celulares, TV, consolas, motores y más. En la solicitud se elige de esta lista y, si no está, se puede escribir uno personalizado.</p>
    {!access.ok ? <p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">Tu usuario necesita permiso para administrar la configuración.</p>
      : result?.error ? <p role="alert" className="rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">No se pudo cargar el catálogo. Verifica que la migración 0097 esté aplicada.</p>
      : <CatalogManager rows={((result?.data ?? []) as (Omit<CatalogRow, "storageOptions"> & { storage_options: number[] | null })[]).map(({ storage_options, ...row }) => ({ ...row, storageOptions: storage_options ?? [] }))}/>}
  </main></div>;
}
