import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractCedulaPortrait } from "@/modules/customers/photo";
import { documentMimeType } from "@/modules/financing/application-documents";
import {
  CUSTOMER_DOCUMENT_BUCKET, customerDocumentExtensions, customerDocumentMaxBytes, type CustomerDocumentType,
} from "@/modules/financing/customer-documents";

export type CustomerDocumentError = "missing" | "too-large" | "invalid-type" | "consent-required" | "forbidden" | "upload-failed";

/** Validates a browser file by content (magic bytes), not by its declared type. */
export type CustomerDocumentFile =
  | { error: CustomerDocumentError; bytes?: undefined; mimeType?: undefined }
  | { error?: undefined; bytes: Buffer; mimeType: keyof typeof customerDocumentExtensions };

export async function readCustomerDocumentFile(file: FormDataEntryValue | null): Promise<CustomerDocumentFile> {
  if (!file || typeof file === "string" || !file.size) return { error: "missing" };
  if (file.size > customerDocumentMaxBytes) return { error: "too-large" };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = documentMimeType(bytes);
  if (!mimeType) return { error: "invalid-type" };
  return { bytes, mimeType };
}

/**
 * Uploads to the private bucket with the user's own session (Storage RLS applies) and then registers
 * the document through an RPC that re-checks permission, recorded consent and that the object exists.
 */
export async function storeCustomerDocument(supabase: SupabaseClient, input: {
  tenantId: string; customerId: string; applicationId: string; type: CustomerDocumentType;
  bytes: Buffer; mimeType: keyof typeof customerDocumentExtensions;
  /** When set, a cédula image also fills the customer's profile photo (only if they have none). */
  profilePhotoUserId?: string;
}): Promise<{ path: string } | { error: CustomerDocumentError }> {
  const path = `${input.tenantId}/${input.customerId}/${input.type}-${randomUUID()}.${customerDocumentExtensions[input.mimeType]}`;
  const upload = await supabase.storage.from(CUSTOMER_DOCUMENT_BUCKET).upload(path, input.bytes, { contentType: input.mimeType, upsert: false });
  if (upload.error) return { error: "upload-failed" };
  const { error } = await supabase.rpc("register_customer_document", {
    p_application_id: input.applicationId, p_document_type: input.type, p_storage_path: path,
    p_content_type: input.mimeType, p_size_bytes: input.bytes.length,
  });
  if (error) {
    // Best effort: drop the untracked object so no personal document is left without a metadata row.
    await supabase.storage.from(CUSTOMER_DOCUMENT_BUCKET).remove([path]);
    if (error.message.includes("CONSENT_REQUIRED")) return { error: "consent-required" };
    if (error.message.includes("FORBIDDEN")) return { error: "forbidden" };
    return { error: "upload-failed" };
  }
  if (input.type === "cedula" && input.profilePhotoUserId && input.mimeType !== "application/pdf") {
    await setProfilePhotoFromCedula(supabase, { tenantId: input.tenantId, customerId: input.customerId, userId: input.profilePhotoUserId, bytes: input.bytes });
  }
  return { path };
}

/** Best effort: never fails the document upload and never overwrites a photo someone already chose. */
async function setProfilePhotoFromCedula(supabase: SupabaseClient, input: { tenantId: string; customerId: string; userId: string; bytes: Buffer }) {
  try {
    const existing = await supabase.from("customer_photos").select("customer_id").eq("tenant_id", input.tenantId).eq("customer_id", input.customerId).maybeSingle();
    if (existing.error || existing.data) return;
    const photo = await extractCedulaPortrait(input.bytes);
    if (!photo) return;
    await supabase.from("customer_photos").insert({
      customer_id: input.customerId, tenant_id: input.tenantId, image_data: `\\x${photo.toString("hex")}`,
      content_type: "image/webp", updated_by: input.userId,
    });
  } catch { /* the portrait is optional */ }
}

export const customerDocumentErrorMessages: Record<CustomerDocumentError, string> = {
  missing: "Adjunta el archivo del documento.",
  "too-large": "El archivo debe pesar 4 MB o menos.",
  "invalid-type": "Adjunta un archivo PDF o una imagen JPG, PNG o WebP válida.",
  "consent-required": "Falta el consentimiento del cliente en esta solicitud.",
  forbidden: "No tienes permiso para subir este documento en esta sucursal.",
  "upload-failed": "No se pudo guardar el documento. Vuelve a intentarlo.",
};
