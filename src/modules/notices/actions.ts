"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { confirmNoticeSent, registerOpenedNotice, saveNoticeReply } from "./log.server";
import { DEFAULT_NOTICE_TEMPLATES, TEMPLATE_BODY_MAX, unknownVariables } from "./templates";

type State = { state: string } | null;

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

/** Deja constancia de que se abrió WhatsApp con un aviso (quién, a quién, qué plantilla, cuándo). Aún no es «enviado». */
export async function logWhatsappNotice(input: { customerId: string; loanId: string | null; templateKey: string; installmentId?: string | null; eventKind?: string | null }) {
  const access = await getTenantAccess("customers.read");
  return access.ok ? registerOpenedNotice(access, input) : { ok: false as const };
}

/** Confirma que el aviso se envió por WhatsApp; guarda fecha y usuario como constancia. */
export async function markNoticeSent(noticeId: string) {
  const access = await getTenantAccess("customers.read");
  if (!access.ok) return { ok: false as const };
  const result = await confirmNoticeSent(access, noticeId);
  if (result.ok) revalidatePath("/avisos");
  return result;
}

/** Registra si el cliente respondió al aviso ya enviado y una nota de lo que dijo (si dejó o prometió algo). */
export async function recordNoticeReply(input: { noticeId: string; status: string; note: string }) {
  const access = await getTenantAccess("customers.read");
  if (!access.ok) return { ok: false as const };
  const result = await saveNoticeReply(access, input);
  if (result.ok) revalidatePath("/avisos");
  return result;
}
