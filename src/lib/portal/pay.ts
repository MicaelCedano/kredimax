import { formatDop } from "@/lib/format-money";

/** WhatsApp para pagos. Por ahora es el mismo para todos los clientes (pedido del usuario; número nuevo desde el 31 dic). */
export const PAYMENT_WHATSAPP = "18298120404";
export const PAYMENT_WHATSAPP_DISPLAY = "829-812-0404";

const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function longDate(iso: string) { const [, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} de ${months[m - 1]}`; }

export type PayInfo = { whatsapp: string; display: string; url: string; message: string };

/** Mensaje prellenado: quién es y qué cuota quiere pagar. */
export function buildPayInfo(fullName: string, next: { dueDate: string; amount: number } | null, seller: string | null): PayInfo {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  const message = next
    ? `Hola${seller ? ` ${seller.trim().split(/\s+/)[0]}` : ""}, soy ${fullName.trim()}. Quiero pagar mi cuota de ${formatDop(next.amount)} del ${longDate(next.dueDate)}. ¿Cómo hago el pago?`
    : `Hola${seller ? ` ${seller.trim().split(/\s+/)[0]}` : ""}, soy ${first ? fullName.trim() : "cliente de KrediMax"}. Quiero hacer un pago. ¿Cómo lo hago?`;
  return {
    whatsapp: PAYMENT_WHATSAPP, display: PAYMENT_WHATSAPP_DISPLAY, message,
    url: `https://wa.me/${PAYMENT_WHATSAPP}?text=${encodeURIComponent(message)}`,
  };
}
