// Descarga todos los archivos de Supabase Storage (cédulas, contratos firmados, evidencias de pago)
// a una carpeta local. Lo usa el workflow "Backup semanal". Uso: node scripts/backup-storage.mjs <carpeta>
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

const base = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const key = process.env.SUPABASE_SECRET_KEY ?? "";
const outDir = resolve(process.argv[2] ?? "storage-backup");
if (!base || !key) throw new Error("Faltan SUPABASE_URL o SUPABASE_SECRET_KEY.");

const headers = { apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) };

async function api(path, init = {}) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${base}/storage/v1/${path}`, { ...init, headers: { ...headers, ...init.headers } });
    if (res.ok) return res;
    if (attempt >= 4) throw new Error(`Storage ${path} -> ${res.status} ${await res.text()}`);
    await new Promise((r) => setTimeout(r, attempt * 2000));
  }
}

async function listAll(bucket, prefix = "") {
  const files = [];
  for (let offset = 0; ; offset += 100) {
    const res = await api(`object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }),
    });
    const page = await res.json();
    for (const item of page) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) files.push(...(await listAll(bucket, path)));
      else files.push(path);
    }
    if (page.length < 100) return files;
  }
}

const buckets = await (await api("bucket")).json();
let total = 0;
for (const { id } of buckets) {
  const names = await listAll(id);
  for (const name of names) {
    const target = resolve(join(outDir, id, name));
    if (!target.startsWith(outDir + sep)) throw new Error(`Ruta sospechosa: ${name}`);
    const res = await api(`object/${encodeURIComponent(id)}/${name.split("/").map(encodeURIComponent).join("/")}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(await res.arrayBuffer()));
    total++;
  }
  console.log(`Bucket ${id}: ${names.length} archivos`);
}
await mkdir(outDir, { recursive: true });
console.log(`Total: ${total} archivos descargados.`);
