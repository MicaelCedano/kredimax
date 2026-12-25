import { getMobileAccess, mobileAccessError } from "@/lib/mobile/access.server";
import { businessDocumentResponse } from "@/modules/financing/business-document-response.server";

export const runtime = "nodejs";

/** Documentos de negocio propio (los mismos que se descargan en la ficha web de la solicitud). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; field: string }> }) {
  const { id, field } = await params;
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  return businessDocumentResponse(access, id, field);
}
