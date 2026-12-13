import { z } from "zod";
import { getMobileAccess, mobileAccessError, mobileJson, noStore } from "@/lib/mobile/access.server";
import { CUSTOMER_DOCUMENT_BUCKET } from "@/modules/financing/customer-documents";

export const runtime = "nodejs";

/** Vista previa de un documento del cliente (cédula, carta de trabajo...). La RLS limita fila y archivo a lo que el usuario puede ver. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(docId).success) return mobileJson({ error: "Documento no encontrado." }, 404);
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const { data: doc, error } = await access.supabase.from("customer_documents").select("storage_path,content_type")
    .eq("tenant_id", access.membership.tenant_id).eq("application_id", id).eq("id", docId).maybeSingle();
  if (error) return mobileJson({ error: "No se pudo consultar el documento." }, 503);
  if (!doc) return mobileJson({ error: "Documento no encontrado." }, 404);
  const { data: file, error: downloadError } = await access.supabase.storage.from(CUSTOMER_DOCUMENT_BUCKET).download(doc.storage_path);
  if (downloadError || !file) return mobileJson({ error: "No se pudo descargar el documento." }, 502);
  return new Response(file, { headers: { ...noStore, "Content-Type": doc.content_type ?? "application/octet-stream" } });
}
