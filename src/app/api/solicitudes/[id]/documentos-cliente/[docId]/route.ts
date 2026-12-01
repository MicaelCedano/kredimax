import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { CUSTOMER_DOCUMENT_BUCKET, customerDocumentExtensions, customerDocumentTypes, type CustomerDocumentType } from "@/modules/financing/customer-documents";

const privateHeaders = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: privateHeaders });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(docId).success) return fail("Documento no encontrado.", 404);
  const access = await getTenantAccess("customers.read");
  if (!access.ok) return fail(access.reason === "unauthenticated" ? "Inicia sesión para descargar el documento." : "No tienes permiso para descargar este documento.", access.reason === "unauthenticated" ? 401 : 403);

  // Row-level security limits both the row and the storage object to the user's branch scope.
  const { data: doc, error } = await access.supabase.from("customer_documents").select("storage_path,document_type,content_type")
    .eq("tenant_id", access.membership.tenant_id).eq("application_id", id).eq("id", docId).maybeSingle();
  if (error) return fail("No se pudo consultar el documento.", 503);
  if (!doc) return fail("Documento no encontrado.", 404);
  const { data: file, error: downloadError } = await access.supabase.storage.from(CUSTOMER_DOCUMENT_BUCKET).download(doc.storage_path);
  if (downloadError || !file) return fail("No se pudo descargar el documento.", 502);
  const extension = customerDocumentExtensions[doc.content_type as keyof typeof customerDocumentExtensions] ?? "bin";
  const label = customerDocumentTypes[doc.document_type as CustomerDocumentType] ?? "Documento";
  return new Response(file, { headers: {
    ...privateHeaders,
    "Content-Type": doc.content_type ?? "application/octet-stream",
    "Content-Disposition": `attachment; filename="documento.${extension}"; filename*=UTF-8''${encodeURIComponent(`${label}.${extension}`)}`,
    "X-Content-Type-Options": "nosniff",
  } });
}
