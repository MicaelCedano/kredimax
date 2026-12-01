import { decimalToCents } from "@/lib/format-money";
import { addIsoCalendarDays } from "@/lib/business-date";

export const EVENT_KINDS = ["recordatorio", "cuota_vencida", "aviso_mora"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const UPCOMING_DAYS = 3;

export const EVENT_LABELS: Record<EventKind, string> = { recordatorio: "Por vencer", cuota_vencida: "Cuota vencida", aviso_mora: "Mora" };

export type PendingInstallment = { id: string; loanId: string; customerId: string; dueDate: string; amountDue: string; amountPaid: string; status: string };
export type PendingFee = { installmentId: string; loanId: string; customerId: string; amount: string; amountPaid: string; waivedAmount: string };
export type PendingNotice = { id: string; customerId: string; installmentId: string | null; eventKind: string | null; status: string };

export type NoticeEvent = {
  customerId: string; kind: EventKind; installmentId: string; loanId: string;
  dueDate: string; amountCents: bigint; daysLate: number;
  state: "pending" | "opened"; noticeId: string | null;
};

function dayNumber(iso: string) { return Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000); }

/**
 * Eventos que merecen un aviso: cuota por vencer (próximos 3 días), cuota vencida y mora.
 * Un evento se identifica por cliente + tipo + cuota más antigua del evento; al pagarse esa cuota
 * aparece el siguiente. Los ya confirmados como enviados no se devuelven.
 */
export function buildNoticeEvents(input: { today: string; installments: PendingInstallment[]; fees: PendingFee[]; notices: PendingNotice[] }): NoticeEvent[] {
  const limit = addIsoCalendarDays(input.today, UPCOMING_DAYS);
  const remaining = (row: PendingInstallment) => decimalToCents(row.amountDue) - decimalToCents(row.amountPaid);
  const open = input.installments.filter((row) => ["pending", "partial", "overdue"].includes(row.status) && remaining(row) > 0n)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
  const events: Omit<NoticeEvent, "state" | "noticeId">[] = [];
  const byCustomer = new Map<string, PendingInstallment[]>();
  for (const row of open) byCustomer.set(row.customerId, [...(byCustomer.get(row.customerId) ?? []), row]);

  for (const [customerId, rows] of byCustomer) {
    const overdue = rows.filter((row) => row.dueDate < input.today);
    if (overdue.length) {
      events.push({ customerId, kind: "cuota_vencida", installmentId: overdue[0].id, loanId: overdue[0].loanId, dueDate: overdue[0].dueDate,
        amountCents: overdue.reduce((sum, row) => sum + remaining(row), 0n), daysLate: dayNumber(input.today) - dayNumber(overdue[0].dueDate) });
    }
    const upcoming = rows.find((row) => row.dueDate >= input.today && row.dueDate <= limit);
    if (upcoming) events.push({ customerId, kind: "recordatorio", installmentId: upcoming.id, loanId: upcoming.loanId, dueDate: upcoming.dueDate, amountCents: remaining(upcoming), daysLate: 0 });
  }

  const dueById = new Map(input.installments.map((row) => [row.id, row.dueDate]));
  const feeByCustomer = new Map<string, PendingFee[]>();
  for (const fee of input.fees) {
    if (decimalToCents(fee.amount) - decimalToCents(fee.amountPaid) - decimalToCents(fee.waivedAmount) <= 0n) continue;
    feeByCustomer.set(fee.customerId, [...(feeByCustomer.get(fee.customerId) ?? []), fee]);
  }
  for (const [customerId, fees] of feeByCustomer) {
    fees.sort((a, b) => (dueById.get(a.installmentId) ?? "9999").localeCompare(dueById.get(b.installmentId) ?? "9999") || a.installmentId.localeCompare(b.installmentId));
    const first = fees[0];
    const due = dueById.get(first.installmentId) ?? input.today;
    events.push({ customerId, kind: "aviso_mora", installmentId: first.installmentId, loanId: first.loanId, dueDate: due,
      amountCents: fees.reduce((sum, fee) => sum + decimalToCents(fee.amount) - decimalToCents(fee.amountPaid) - decimalToCents(fee.waivedAmount), 0n),
      daysLate: Math.max(0, dayNumber(input.today) - dayNumber(due)) });
  }

  const result: NoticeEvent[] = [];
  for (const event of events) {
    const matches = input.notices.filter((n) => n.customerId === event.customerId && n.eventKind === event.kind && n.installmentId === event.installmentId);
    if (matches.some((n) => n.status === "sent")) continue;
    const opened = matches.find((n) => n.status === "opened");
    result.push({ ...event, state: opened ? "opened" : "pending", noticeId: opened?.id ?? null });
  }
  return result.sort((a, b) => b.daysLate - a.daysLate || a.dueDate.localeCompare(b.dueDate));
}
