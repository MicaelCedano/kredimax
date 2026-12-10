"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { PRODUCT_CATEGORIES, STORAGE_CHOICES, categoryLabel, storageLabel, type ProductCategory } from "@/modules/catalog/categories";
import { saveProductModel, setProductModelActive, type CatalogActionState } from "@/modules/catalog/actions";

export type CatalogRow = { id: string; category: ProductCategory; brand: string; model: string; active: boolean; storageOptions: number[] };
const input = "km-input mt-1.5 w-full rounded-lg border border-field-border bg-surface px-3 py-2.5 text-sm font-normal";
const messages: Record<CatalogActionState["state"], string> = {
  idle: "", saved: "Modelo guardado.", duplicate: "Ese modelo ya existe en esa categoría.", invalid: "Completa categoría, marca y modelo.",
  error: "No se pudo guardar. Intenta de nuevo.", forbidden: "Tu usuario no puede administrar el catálogo.",
};

export function CatalogManager({ rows }: { rows: CatalogRow[] }) {
  const [editing, setEditing] = useState<CatalogRow | null>(null);
  const [state, action] = useActionState(saveProductModel, { state: "idle" } as CatalogActionState);
  const [filter, setFilter] = useState("");
  const [formCategory, setFormCategory] = useState<string>("phone");
  const [formVersion, setFormVersion] = useState(0);
  // Leave edit mode and clear the fields only once the server confirms the save.
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) { setSeenState(state); if (state.state === "saved") { setEditing(null); setFormCategory("phone"); setFormVersion((version) => version + 1); } }
  const visible = rows.filter((row) => !filter || row.category === filter);
  return <div className="grid max-w-6xl gap-6 lg:grid-cols-[340px_1fr]">
    <form key={`${editing?.id ?? "new"}-${formVersion}`} action={action} className="km-panel h-fit space-y-4 p-5">
      <h2 className="text-base font-semibold text-ink">{editing ? "Editar modelo" : "Agregar modelo"}</h2>
      {editing && <input type="hidden" name="id" value={editing.id}/>}
      <label className="block text-xs font-semibold text-secondary">Categoría
        <select name="category" required defaultValue={editing?.category ?? "phone"} onChange={(e) => setFormCategory(e.target.value)} className={input}>{PRODUCT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
      <label className="block text-xs font-semibold text-secondary">Marca<input name="brand" required maxLength={80} list="catalog-brands" defaultValue={editing?.brand} placeholder="Samsung" className={input}/><datalist id="catalog-brands">{[...new Set(rows.map((row) => row.brand))].map((brand) => <option key={brand} value={brand}/>)}</datalist></label>
      <label className="block text-xs font-semibold text-secondary">Modelo<input name="model" required maxLength={120} defaultValue={editing?.model} placeholder="Galaxy A15 128GB" className={input}/></label>
      {formCategory === "phone" && <fieldset><legend className="text-xs font-semibold text-secondary">Capacidades disponibles</legend><div className="mt-2 flex flex-wrap gap-2">{STORAGE_CHOICES.map((gb) => <label key={gb} className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs"><input type="checkbox" name="storage" value={gb} defaultChecked={editing?.storageOptions.includes(gb) ?? false}/>{storageLabel(gb)}</label>)}</div></fieldset>}
      {state.state !== "idle" && <p role="status" className="text-xs text-secondary">{messages[state.state]}</p>}
      <div className="flex gap-2"><SubmitButton className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white">{editing ? "Guardar cambios" : "Agregar"}</SubmitButton>
        {editing && <button type="button" onClick={() => { setEditing(null); setFormCategory("phone"); }} className="rounded-lg border border-line px-4 py-2.5 text-sm">Cancelar</button>}</div>
    </form>
    <section className="km-panel p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-semibold text-ink">Modelos ({visible.length})</h2>
        <select aria-label="Filtrar por categoría" value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-lg border border-field-border bg-surface px-3 py-2 text-sm"><option value="">Todas las categorías</option>{PRODUCT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
      {!visible.length ? <p className="text-sm text-muted">Aún no hay modelos. Agrégalos a la izquierda y aparecerán en la solicitud.</p> :
        <ul className="divide-y divide-line">{visible.map((row) => <li key={row.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${row.active ? "" : "opacity-60"}`}>
          <div><p className="text-sm font-semibold text-ink">{row.brand} {row.model}</p><p className="text-xs text-muted">{categoryLabel(row.category)}{row.storageOptions.length > 0 ? ` · ${row.storageOptions.map(storageLabel).join(" / ")}` : ""}{row.active ? "" : " · Oculto"}</p></div>
          <div className="flex gap-2"><button type="button" onClick={() => { setEditing(row); setFormCategory(row.category); }} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Editar</button>
            <form action={setProductModelActive}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="active" value={String(!row.active)}/><button className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">{row.active ? "Ocultar" : "Mostrar"}</button></form></div>
        </li>)}</ul>}
    </section>
  </div>;
}
