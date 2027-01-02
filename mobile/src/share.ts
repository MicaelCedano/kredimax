import { File } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { withFreshSession, type FileSource } from "./api";
import { fileName, freshFolder } from "./documents";

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
type Table = { title?: string; headers: string[]; rows: string[][] };

/** Documento para compartir o imprimir, con el mismo contenido que la versión impresa de la web. */
export function documentHtml({ title, subtitle, highlight, fields, tables, notes }: {
  title: string; subtitle?: string; highlight?: { label: string; value: string }; fields: [string, string][]; tables: Table[]; notes?: string[];
}) {
  const cell = (tag: string, text: string, index: number, total: number) => `<${tag}${index === total - 1 ? ' class="r"' : ""}>${escape(text)}</${tag}>`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>
@page{margin:32px}*{box-sizing:border-box}body{font-family:Roboto,Arial,sans-serif;color:#1D1D1F;font-size:12px;line-height:1.5;margin:0}
.brand{font-size:24px;font-weight:700;letter-spacing:-1px}.brand b{color:#0062CC}h1{font-size:19px;margin:14px 0 2px}h2{font-size:13px;margin:20px 0 6px}.m{color:#6E6E73}
.hi{margin:14px 0;border:1px solid #C9DFFF;background:#EAF3FF;border-radius:10px;padding:12px 16px}.hi strong{display:block;font-size:24px}
.f{display:flex;flex-wrap:wrap;margin-top:10px}.f div{width:50%;padding:5px 12px 5px 0}.f span{display:block;font-size:11px;color:#6E6E73}
table{width:100%;border-collapse:collapse}tr{page-break-inside:avoid}th{text-align:left;font-size:11px;color:#6E6E73;background:#F8F8FA}th,td{padding:6px 8px;border-bottom:1px solid #E5E5EA}.r{text-align:right}
</style></head><body><div class="brand">Kredi<b>Max</b></div><h1>${escape(title)}</h1>${subtitle ? `<p class="m" style="margin:0">${escape(subtitle)}</p>` : ""}
${highlight ? `<div class="hi"><span class="m">${escape(highlight.label)}</span><strong>${escape(highlight.value)}</strong></div>` : ""}
<div class="f">${fields.map(([label, value]) => `<div><span>${escape(label)}</span>${escape(value)}</div>`).join("")}</div>
${tables.filter((table) => table.rows.length).map((table) => `${table.title ? `<h2>${escape(table.title)}</h2>` : ""}<table><thead><tr>${table.headers.map((text, i) => cell("th", text, i, table.headers.length)).join("")}</tr></thead><tbody>${table.rows.map((row) => `<tr>${row.map((text, i) => cell("td", text, i, row.length)).join("")}</tr>`).join("")}</tbody></table>`).join("")}
${(notes ?? []).map((note) => `<p class="m">${escape(note)}</p>`).join("")}</body></html>`;
}

// iPhone no aplica el margen de @page; Android ignora esta opción.
const IOS_MARGINS = { top: 32, right: 32, bottom: 32, left: 32 };

/** Crea el PDF y abre el menú de compartir para enviarlo por WhatsApp, guardarlo o imprimirlo. */
export async function sharePdf(name: string, html: string) {
  const { uri } = await Print.printToFileAsync({ html, margins: IOS_MARGINS });
  const target = new File(freshFolder(), `${fileName(name)}.pdf`);
  new File(uri).moveSync(target);
  await Sharing.shareAsync(target.uri, { mimeType: "application/pdf", dialogTitle: name });
}

/** Descarga un CSV con la sesión actual y abre el menú de compartir para enviarlo o guardarlo. */
export async function shareCsv(source: () => FileSource, name: string) {
  const target = new File(freshFolder(), `${fileName(name)}.csv`);
  await withFreshSession(source, ({ uri, headers }) => File.downloadFileAsync(uri, target, { headers, idempotent: true }));
  await Sharing.shareAsync(target.uri, { mimeType: "text/csv", dialogTitle: name });
}
