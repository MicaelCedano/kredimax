"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { DEFAULT_NOTICE_TEMPLATES, TEMPLATE_BODY_MAX, unknownVariables } from "./templates";

type State = { state: string } | null;
const uuid = z.string().uuid();

export async function saveNoticeTemplates(_previous: State, formData: FormData): Promise<State> {
  const access = await getTenantAccess("settings.manage");
  if (!access.ok) {
    if (access.reason === "unauthenticated") redirect("/login");
    return { state: access.reason };
  }
  const tenantId = access.membership.tenant_id;
  const upserts: { tenant_id: string; key: string; name: string; body: string; updated_by: string; updated_at: string }[] = [];
  const resets: string[] = [];
  for (const template of DEFAULT_NOTICE_TEMPLATES) {
    const body = String(formData.get(`body_${template.key}`) ?? "").replace(/\r\n/g, "\n").trim();
    if (!body || body.length > TEMPLATE_BODY_MAX || unknownVariables(body).length) return { state: "templates-invalid" };
    if (body === template.body) resets.push(template.key);
    else upserts.push({ tenant_id: tenantId, key: template.key, name: template.name, body, updated_by: access.userId, updated_at: new Date().toISOString() });
  }
  if (upserts.length) {
    const { error } = await access.supabase.from("whatsapp_templates").upsert(upserts, { onConflict: "tenant_id,key" });
    if (error) return { state: "templates-save-error" };
  }
  if (resets.length) {
    // Volver al texto por defecto = quitar el texto propio de la empresa.
    const { error } = await access.supabase.from("whatsapp_templates").delete().eq("tenant_id", tenantId).in("key", resets);
    if (error) return { state: "templates-save-error" };
  }
  revalidatePath("/configuracion");
  revalidatePath("/cobros");
  redirect("/configuracion?estado=plantillas-guardadas");
}

const noticeSchema = z.object({
  customerId: uuid, loanId: uuid.nullable(), installmentId: uuid.nullable(),
  eventKind: z.enum(["recordatorio", "cuota_vencida", "aviso_mora"]).nullable(),
  templateKey: z.enum(DEFAULT_NOTICE_TEMPLATES.map((item) => item.key) as [string, ...string[]]),
});

/** Deja constancia de que se abrió WhatsApp con un aviso (quién, a quién, qué plantilla, cuándo). Aún no es «enviado». */
export async function logWhatsappNotice(input: { customerId: string; loanId: string | null; templateKey: string; installmentId?: string | null; eventKind?: string | null }) {
  const parsed = noticeSchema.safeParse({ installmentId: null, eventKind: null, ...input });
  if (!parsed.success) return { ok: false as const };
  const access = await getTenantAccess("customers.read");
  if (!access.ok) return { ok: false as const };
  const { data, error } = await access.supabase.from("whatsapp_notices").insert({
    tenant_id: access.membership.tenant_id, customer_id: parsed.data.customerId, loan_id: parsed.data.loanId,
    installment_id: parsed.data.installmentId, event_kind: parsed.data.eventKind,
    template_key: parsed.data.templateKey, sent_by: access.userId,
  }).select("id").single();
  if (error || !data) return { ok: false as const };
  return { ok: true as const, id: data.id as string };
}

/** Confirma que el aviso se envió por WhatsApp; guarda fecha y usuario como constancia. */
export async function markNoticeSent(noticeId: string) {
  if (!uuid.safeParse(noticeId).success) return { ok: false as const };
  const access = await getTenantAccess("customers.read");
  if (!access.ok) return { ok: false as const };
  const { data, error } = await access.supabase.from("whatsapp_notices").update({ status: "sent" })
    .eq("tenant_id", access.membership.tenant_id).eq("id", noticeId).eq("status", "opened").select("id");
  if (error || !data?.length) return { ok: false as const };
  revalidatePath("/avisos");
  return { ok: true as const };
}

const replySchema = z.object({ noticeId: uuid, status: z.enum(["replied", "no_reply"]), note: z.string().trim().max(500) });

/** Registra si el cliente respondió al aviso ya enviado y una nota de lo que dijo (si dejó o prometió algo). */
export async function recordNoticeReply(input: { noticeId: string; status: string; note: string }) {
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const access = await getTenantAccess("customers.read");
  if (!access.ok) return { ok: false as const };
  const { data, error } = await access.supabase.from("whatsapp_notices")
    .update({ reply_status: parsed.data.status, reply_note: parsed.data.note || null })
    .eq("tenant_id", access.membership.tenant_id).eq("id", parsed.data.noticeId).eq("status", "sent").select("id");
  if (error || !data?.length) return { ok: false as const };
  revalidatePath("/avisos");
  return { ok: true as const };
}
