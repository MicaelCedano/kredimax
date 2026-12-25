import { centsToDecimal } from "@/lib/format-money";
import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { loadNoticeData } from "@/modules/notices/data.server";
import { confirmNoticeSent, registerOpenedNotice, saveNoticeReply } from "@/modules/notices/log.server";
import { EVENT_LABELS, UPCOMING_DAYS } from "@/modules/notices/pending";
import { loadNoticeBoard, NO_REPLY_AFTER_HOURS, type SentNotice } from "@/modules/notices/pending.server";

export const runtime = "nodejs";
const forbidden = "Tu usuario necesita permiso para consultar clientes.";
const sentRow = (row: SentNotice) => ({
  id: row.id, customerId: row.customerId, customerName: row.customerName, sentAt: row.sentAt, sentBy: row.sentByName ?? "Usuario", replyStatus: row.replyStatus, replyNote: row.replyNote,
  label: row.eventKind ? EVENT_LABELS[row.eventKind as keyof typeof EVENT_LABELS] ?? row.eventKind : row.templateKey.replaceAll("_", " "),
});

/** Avisos por WhatsApp: pendientes con su mensaje ya escrito, enviados y sin respuesta, como /avisos en la web. */
export async function GET(request: Request) {
  const access = await getMobileAccess(request, "customers.read");
  if (!access.ok) return mobileAccessError(access.reason, forbidden);
  try {
    const board = await loadNoticeBoard(access);
    const customers = [...new Set(board.events.map((event) => event.customerId))].map((id) => ({ id, name: board.customerById.get(id)?.name ?? "Cliente" }));
    const { templates, vars } = await loadNoticeData(access, customers);
    return mobileJson({
      upcomingDays: UPCOMING_DAYS, noReplyHours: NO_REPLY_AFTER_HOURS, templates, vars,
      pending: board.events.map((event) => ({
        customerId: event.customerId, customerName: board.customerById.get(event.customerId)?.name ?? "Cliente", phone: board.customerById.get(event.customerId)?.phone ?? null,
        kind: event.kind, label: EVENT_LABELS[event.kind], installmentId: event.installmentId, loanId: event.loanId, dueDate: event.dueDate, amount: centsToDecimal(event.amountCents), daysLate: event.daysLate, noticeId: event.noticeId,
      })),
      sent: board.sent.map(sentRow), unanswered: board.unanswered.map(sentRow),
    });
  } catch { return mobileJson({ error: "No se pudieron consultar los avisos. Inténtalo otra vez." }, 503); }
}

/** Constancia del aviso: se abrió WhatsApp, se confirmó el envío o el cliente respondió. */
export async function POST(request: Request) {
  const access = await getMobileAccess(request, "customers.read");
  if (!access.ok) return mobileAccessError(access.reason, forbidden);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const result = body?.action === "opened" ? await registerOpenedNotice(access, body)
    : body?.action === "sent" ? await confirmNoticeSent(access, body.noticeId)
    : body?.action === "reply" ? await saveNoticeReply(access, body) : { ok: false as const };
  return result.ok ? mobileJson(result) : mobileJson({ error: "No se pudo guardar; intenta de nuevo." }, 400);
}
