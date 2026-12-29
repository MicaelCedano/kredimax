"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { customerDocumentErrorMessages, readCustomerDocumentFile, storeCustomerDocument } from "@/lib/customer-documents.server";
import { DOCUMENT_CONSENT_VERSION } from "@/modules/financing/customer-documents";

export type CustomerDocumentUploadState = { error?: string; saved?: boolean };

/** Uploads a cédula, signed contract or equipment invoice to the private bucket for an existing application. */
export async function uploadApplicationDocument(_previous: CustomerDocumentUploadState, formData: FormData): Promise<CustomerDocumentUploadState> {
  const parsed = z.object({
    applicationId: z.string().uuid(),
    type: z.enum(["cedula", "carta_trabajo", "contrato_firmado", "factura_equipo"]),
    documentConsent: z.string(),
  }).safeParse({ applicationId: formData.get("applicationId"), type: formData.get("type"), documentConsent: String(formData.get("documentConsent") ?? "") });
  if (!parsed.success) return { error: "Solicitud o tipo de documento no válido." };
  const access = await getTenantAccess(["contrato_firmado", "factura_equipo"].includes(parsed.data.type) ? "financing.activate" : "customers.write");
  if (!access.ok) return { error: customerDocumentErrorMessages.forbidden };
  const file = await readCustomerDocumentFile(formData.get("file"));
  if (file.error) return { error: customerDocumentErrorMessages[file.error] };

  const { data: application, error } = await access.supabase.from("credit_applications").select("customer_id,document_consent_at")
    .eq("tenant_id", access.membership.tenant_id).eq("id", parsed.data.applicationId).maybeSingle();
  if (error || !application) return { error: "La solicitud no está disponible." };
  if (!application.document_consent_at) {
    if (parsed.data.documentConsent !== "on") return { error: customerDocumentErrorMessages["consent-required"] };
    const consent = await access.supabase.rpc("record_application_document_consent", { p_application_id: parsed.data.applicationId, p_version: DOCUMENT_CONSENT_VERSION });
    if (consent.error) return { error: customerDocumentErrorMessages.forbidden };
  }
  const stored = await storeCustomerDocument(access.supabase, {
    tenantId: access.membership.tenant_id, customerId: application.customer_id, applicationId: parsed.data.applicationId,
    type: parsed.data.type, bytes: file.bytes, mimeType: file.mimeType, profilePhotoUserId: access.userId,
  });
  if ("error" in stored) return { error: customerDocumentErrorMessages[stored.error] };
  revalidatePath(`/solicitudes/${parsed.data.applicationId}`);
  revalidatePath("/clientes");
  if (parsed.data.type === "factura_equipo") {
    revalidatePath(`/solicitudes/${parsed.data.applicationId}/entrega`);
    revalidatePath("/financiamientos");
    revalidatePath("/financiamientos/[id]", "page");
  }
  return { saved: true };
}
