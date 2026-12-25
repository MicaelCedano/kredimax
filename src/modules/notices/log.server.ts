import { z } from "zod";
import type { getTenantAccess } from "@/lib/security/tenant-access";
import { DEFAULT_NOTICE_TEMPLATES } from "./templates";

// Constancia de los avisos por WhatsApp. Compartido por la web (server actions) y la app (/api/movil/avisos).
type Access = Extract<Awaited<ReturnType<typeof getTenantAccess>>, { ok: true }>;
const uuid = z.string().uuid();
const noticeSchema = z.object({
  customerId: uuid, loanId: uuid.nullable(), installmentId: uuid.nullable(),
  eventKind: z.enum(["recordatorio", "cuota_vencida", "aviso_mora"]).nullable(),
  templateKey: z.enum(DEFAULT_NOTICE_TEMPLATES.map((item) => item.key) as [string, ...string[]]),
});
const replySchema = z.object({ noticeId: uuid, status: z.enum(["replied", "no_reply"]), note: z.string().trim().max(500) });

export async function registerOpenedNotice(access: Access, input: object) {
  const parsed = noticeSchema.safeParse({ installmentId: null, eventKind: null, ...input });
  if (!parsed.success) return { ok: false as const };
  const { data, error } = await access.supabase.from("whatsapp_notices").insert({
    tenant_id: access.membership.tenant_id, customer_id: parsed.data.customerId, loan_id: parsed.data.loanId,
    installment_id: parsed.data.installmentId, event_kind: parsed.data.eventKind,
    template_key: parsed.data.templateKey, sent_by: access.userId,
  }).select("id").single();
  if (error || !data) return { ok: false as const };
  return { ok: true as const, id: data.id as string };
}

export async function confirmNoticeSent(access: Access, noticeId: unknown) {
  const id = uuid.safeParse(noticeId);
  if (!id.success) return { ok: false as const };
  const { data, error } = await access.supabase.from("whatsapp_notices").update({ status: "sent" })
    .eq("tenant_id", access.membership.tenant_id).eq("id", id.data).eq("status", "opened").select("id");
  return error || !data?.length ? { ok: false as const } : { ok: true as const };
}

export async function saveNoticeReply(access: Access, input: unknown) {
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const { data, error } = await access.supabase.from("whatsapp_notices")
    .update({ reply_status: parsed.data.status, reply_note: parsed.data.note || null })
    .eq("tenant_id", access.membership.tenant_id).eq("id", parsed.data.noticeId).eq("status", "sent").select("id");
  return error || !data?.length ? { ok: false as const } : { ok: true as const };
}
