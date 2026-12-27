import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { fetchCatalog, saveCatalogModel, setCatalogModelActive, type Catalog, type CatalogModel } from "../api";
import { count } from "../format";
import { Plus, Search } from "../icons";
import { Columns, RowGrid } from "../layout";
import { FormSheet, Page, useStyles } from "../page";
import { useTheme } from "../theme";
import { errorText, useRemote } from "../useRemote";
import { Button, EmptyState, Input, Notice, Panel, PanelHeading, Select } from "../ui";

const SHOWN = 60;
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Catálogo de modelos, como /catalogo en la web: agregar, editar, ocultar y mostrar. */
export function CatalogScreen() {
  const s = useStyles();
  const { c } = useTheme();
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(SHOWN);
  const [editing, setEditing] = useState<CatalogModel | "new" | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const { data, error, busy, reload } = useRemote(fetchCatalog, "No se pudo cargar el catálogo.");
  const words = plain(text).split(/\s+/).filter(Boolean);
  const visible = (data?.items ?? []).filter((row) => (!category || row.category === category) && words.every((word) => plain(`${row.brand} ${row.model}`).includes(word)));
  const storageLabel = (value: number) => data?.storage.find((item) => item.value === value)?.label ?? `${value} GB`;
  async function toggle(row: CatalogModel) {
    setSaving(row.id);
    try { await setCatalogModelActive(row.id, !row.active); await reload(); }
    catch (e) { Alert.alert("No se guardó el cambio", errorText(e, "Intenta de nuevo.")); }
    finally { setSaving(null); }
  }
  return (
    <Page title="Catálogo de modelos" description="Los modelos que se pueden elegir al crear una solicitud." error={error} busy={busy} loaded={Boolean(data)} onReload={reload}
      action={data ? <Button icon={Plus} label="Agregar modelo" onPress={() => setEditing("new")} /> : undefined}>
      {data ? <>
        <Panel style={s.filters}><Columns gap={14}>
          <Input label="Buscar" value={text} onChangeText={(value) => { setText(value); setLimit(SHOWN); }} placeholder="Marca o modelo" autoCorrect={false} maxLength={80} right={<View style={{ paddingRight: 14 }}><Search size={18} color={c.muted} /></View>} />
          <Select label="Categoría" value={category} onChange={(value) => { setCategory(value); setLimit(SHOWN); }} options={[{ value: "", label: "Todas las categorías" }, ...data.categories]} />
        </Columns></Panel>
        <Panel flush>
          <PanelHeading title={`Modelos (${count(visible.length)})`} />
          <RowGrid line={c.line}>{visible.slice(0, limit).map((row) => (
            <View key={row.id} style={s.row}>
              <View style={{ opacity: row.active ? 1 : 0.6 }}><Text style={s.strong}>{row.brand} {row.model}</Text><Text style={s.small}>{row.categoryLabel}{row.storage.length ? ` · ${row.storage.map(storageLabel).join(" / ")}` : ""}{row.active ? "" : " · Oculto"}</Text></View>
              <View style={s.chips}><Button small kind="secondary" label="Editar" onPress={() => setEditing(row)} /><Button small kind="secondary" label={row.active ? "Ocultar" : "Mostrar"} busy={saving === row.id} disabled={saving !== null} onPress={() => toggle(row)} /></View>
            </View>
          ))}</RowGrid>
          {!visible.length ? <EmptyState title="No hay modelos" description={text || category ? "Prueba con otra búsqueda o categoría." : "Agrega el primero y aparecerá en la solicitud."} /> : null}
          {visible.length > limit ? <View style={[s.row, s.divider]}><Button kind="secondary" label={`Ver más (${count(visible.length - limit)})`} onPress={() => setLimit(limit + SHOWN)} /></View> : null}
        </Panel>
        {editing ? <ModelSheet catalog={data} model={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} /> : null}
      </> : null}
    </Page>
  );
}

function ModelSheet({ catalog, model, onClose, onSaved }: { catalog: Catalog; model: CatalogModel | null; onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const [category, setCategory] = useState(model?.category ?? "phone");
  const [brand, setBrand] = useState(model?.brand ?? "");
  const [name, setName] = useState(model?.model ?? "");
  const [storage, setStorage] = useState<number[]>(model?.storage ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Marcas ya usadas que empiezan igual, para no crear dos escritas distinto.
  const typed = plain(brand.trim());
  const brands = typed ? [...new Set(catalog.items.map((item) => item.brand))].filter((item) => item !== brand && plain(item).startsWith(typed)).slice(0, 5) : [];
  async function save() {
    if (!brand.trim() || !name.trim()) { setError("Completa categoría, marca y modelo."); return; }
    setBusy(true); setError(null);
    try { await saveCatalogModel({ id: model?.id ?? null, category, brand, model: name, storage }); onSaved(); }
    catch (e) { setError(errorText(e, "No se pudo guardar. Intenta de nuevo.")); setBusy(false); }
  }
  return (
    <FormSheet title={model ? "Editar modelo" : "Agregar modelo"} onClose={onClose} busy={busy}>
      <Select label="Categoría" value={category} onChange={setCategory} options={catalog.categories} />
      <Input label="Marca" value={brand} onChangeText={setBrand} placeholder="Samsung" maxLength={80} autoCorrect={false} />
      {brands.length ? <View style={s.chips}>{brands.map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => setBrand(item)} style={s.chip}><Text style={s.chipText}>{item}</Text></Pressable>)}</View> : null}
      <Input label="Modelo" value={name} onChangeText={setName} placeholder="Galaxy A15" maxLength={120} autoCorrect={false} />
      {category === "phone" ? (
        <View style={{ gap: 8 }}>
          <Text style={s.strong}>Capacidades disponibles</Text>
          <View style={s.chips}>{catalog.storage.map(({ value, label }) => {
            const active = storage.includes(value);
            return <Pressable key={value} accessibilityRole="checkbox" accessibilityState={{ checked: active }} onPress={() => setStorage(active ? storage.filter((item) => item !== value) : [...storage, value])} style={[s.chip, active && { borderColor: c.accent, backgroundColor: c.accentSoft }]}><Text style={[s.chipText, active && { color: c.accent }]}>{label}</Text></Pressable>;
          })}</View>
        </View>
      ) : null}
      {error ? <Notice tone="danger" text={error} /> : null}
      <Button label={model ? "Guardar cambios" : "Agregar"} busy={busy} onPress={save} />
    </FormSheet>
  );
}
