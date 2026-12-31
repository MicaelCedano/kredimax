import { randomUUID } from "node:crypto";
import { businessDocumentExtensions, type BusinessDocumentField } from "@/modules/financing/application-income";
import type { BusinessApplicationDocument } from "@/modules/financing/application-documents";

/**
 * Adjuntos de solicitudes en el Storage de la propia instalación (APPLICATION_DOCUMENTS_STORAGE=local),
 * en lugar de Google Drive. El bucket es privado y no tiene políticas para usuarios: solo el servidor
 * lee y escribe, después de comprobar el acceso a la solicitud.
 */
export const applicationDocumentsBucket = "application-documents";

type Context = { tenantId: string; submissionKey: string; actorId: string };

// Importación diferida: "server-only" solo se resuelve dentro de Next.
async function adminStorage() {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  return createSupabaseAdminClient().storage;
}

export function isLocalApplicationStorage() {
  return process.env.APPLICATION_DOCUMENTS_STORAGE === "local";
}

function objectPath(context: Context, field: BusinessDocumentField, id: string) {
  return `${context.tenantId}/${context.submissionKey}/${context.actorId}/${field}/${id}`;
}

export async function uploadLocalApplicationDocuments(documents: BusinessApplicationDocument[], context: Context) {
  const storage = await adminStorage();
  const created = await storage.createBucket(applicationDocumentsBucket, { public: false });
  if (created.error && !/already exists/i.test(created.error.message)) throw new Error("No se pudo preparar el almacenamiento de adjuntos.");
  const bucket = storage.from(applicationDocumentsBucket);
  const saved = documents.map((document) => ({ document, driveFileId: randomUUID() }));
  const remove = async (items: typeof saved) => {
    if (!items.length) return;
    const { error } = await bucket.remove(items.map(({ document, driveFileId }) => objectPath(context, document.field, driveFileId)));
    if (error) console.error("[KrediMax] No se pudo limpiar un adjunto de solicitud.");
  };
  const results = await Promise.all(saved.map(({ document, driveFileId }) =>
    bucket.upload(objectPath(context, document.field, driveFileId), document.bytes, { contentType: document.mimeType, upsert: false })));
  if (results.some((result) => result.error)) {
    await remove(saved);
    throw new Error("No se pudieron guardar todos los documentos.");
  }
  return {
    // Se conserva el nombre "driveFileId": es la clave que ya guarda y lee la solicitud.
    documents: saved.map(({ document, driveFileId }) => ({ field: document.field, driveFileId })),
    discardUnlinked: (linkedIds: (string | undefined)[] = []) => remove(saved.filter((item) => !linkedIds.includes(item.driveFileId))),
  };
}

export async function downloadLocalApplicationDocument(id: string, field: BusinessDocumentField, context: Context) {
  const { data, error } = await (await adminStorage()).from(applicationDocumentsBucket).download(objectPath(context, field, id));
  if (error || !data) return null;
  const mimeType = data.type as keyof typeof businessDocumentExtensions;
  if (!Object.hasOwn(businessDocumentExtensions, mimeType)) return null;
  return { body: data.stream(), mimeType, extension: businessDocumentExtensions[mimeType] };
}
