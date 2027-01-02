import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { PortalReceipt } from "./receipt.server";

const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const methodLabels: Record<string, string> = { cash: "Efectivo", bank_transfer: "Transferencia bancaria", card: "Tarjeta", other: "Otro", unspecified: "No especificado" };
const money = (value: number) => `RD$ ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function longDate(iso: string) { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} de ${months[m - 1]} de ${y}`; }
function paidDate(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo", dateStyle: "short", timeStyle: "short", hourCycle: "h12" }).format(new Date(iso));
  return `${longDate(parts.slice(0, 10))}, ${parts.slice(12)}`;
}
// Helvetica estándar solo admite WinAnsi: se quitan caracteres fuera de ese rango para que nunca falle.
const safe = (text: string) => text.replace(/[^\x20-\x7E\u00A1-\u00FF]/g, "?");

/** Recibo en PDF de una página, listo para guardar o compartir. */
export async function buildReceiptPdf(r: PortalReceipt): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Recibo ${r.receiptNumber ?? r.paymentId}`);
  pdf.setProducer("KrediMax");
  let page = pdf.addPage([595, 842]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.07, 0.16, 0.29), blue = rgb(0, 0.42, 0.88), ink = rgb(0.11, 0.11, 0.12), muted = rgb(0.43, 0.43, 0.45), line = rgb(0.9, 0.9, 0.92);
  const left = 48, right = 547;
  let y = 842;

  page.drawRectangle({ x: 0, y: 842 - 90, width: 595, height: 90, color: navy });
  page.drawText("KrediMax", { x: left, y: 842 - 52, size: 28, font: bold, color: rgb(1, 1, 1) });
  if (r.company.trim().toLowerCase() !== "kredimax") page.drawText(safe(r.company), { x: left, y: 842 - 72, size: 10, font: regular, color: rgb(0.8, 0.85, 0.95) });
  page.drawText("RECIBO DE PAGO", { x: right - bold.widthOfTextAtSize("RECIBO DE PAGO", 14), y: 842 - 46, size: 14, font: bold, color: rgb(1, 1, 1) });
  const no = r.receiptNumber ?? "Histórico";
  page.drawText(safe(no), { x: right - regular.widthOfTextAtSize(safe(no), 11), y: 842 - 64, size: 11, font: regular, color: rgb(0.8, 0.85, 0.95) });
  y = 842 - 130;

  page.drawText("Monto recibido", { x: left, y, size: 10, font: regular, color: muted });
  y -= 34;
  page.drawText(money(r.amount), { x: left, y, size: 30, font: bold, color: blue });
  y -= 18;
  page.drawText(r.kind === "down_payment" ? "Pago inicial" : "Pago de cuota", { x: left, y, size: 11, font: regular, color: ink });
  y -= 30;
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: line });
  y -= 24;

  const rows: [string, string][] = [
    ["Cliente", r.customerName], ["Cédula", r.cedula || "No registrada"], ...(r.paidOn ? [["Fecha del pago", longDate(r.paidOn)], ["Registrado el", paidDate(r.paidAt)]] as [string, string][] : [["Fecha del pago", paidDate(r.paidAt)]] as [string, string][]),
    ["Método", methodLabels[r.method] ?? r.method], ["Referencia", r.reference || "Sin referencia"],
    ["Contrato", r.contractNumber ?? "-"], ["Equipo", r.device],
  ];
  for (const [label, value] of rows) {
    page.drawText(safe(label), { x: left, y, size: 10, font: regular, color: muted });
    page.drawText(safe(value).slice(0, 70), { x: left + 140, y, size: 11, font: bold, color: ink });
    y -= 22;
  }
  y -= 6;
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: line });
  y -= 24;

  page.drawText("Aplicación del pago", { x: left, y, size: 12, font: bold, color: ink });
  y -= 22;
  const ensureRoom = () => {
    if (y < 110) { page = pdf.addPage([595, 842]); y = 842 - 60; }
  };
  const item = (label: string, amount: number) => {
    ensureRoom();
    page.drawText(safe(label), { x: left, y, size: 11, font: regular, color: ink });
    const text = money(amount);
    page.drawText(text, { x: right - bold.widthOfTextAtSize(text, 11), y, size: 11, font: bold, color: ink });
    y -= 20;
  };
  if (r.lateFee > 0) item("Mora", r.lateFee);
  for (const row of r.installments) item(`Cuota ${row.sequence} (vence ${longDate(row.dueDate)})`, row.amount);
  if (r.capital) {
    item("Abono a capital", r.capital.extra);
    ensureRoom();
    page.drawText(`Interés ahorrado: ${money(r.capital.savedInterest)} · Capital pendiente: ${money(r.capital.remainingAfter)}`, { x: left, y, size: 9, font: regular, color: muted });
    y -= 20;
  }
  if (!r.installments.length && !r.lateFee && !r.capital) item("Pago aplicado a tu financiamiento", r.amount);

  ensureRoom();
  y -= 6;
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: line });
  y -= 22;
  page.drawText(safe(`Folio: ${r.paymentId}`), { x: left, y, size: 8, font: regular, color: muted });
  page.drawText("Gracias por tu pago. Guarda este recibo como comprobante.", { x: left, y: 60, size: 10, font: regular, color: muted });
  return pdf.save();
}
