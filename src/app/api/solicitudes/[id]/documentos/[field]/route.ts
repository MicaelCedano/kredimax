import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { businessDocumentResponse, documentError } from "@/modules/financing/business-document-response.server";
import { businessDocumentRequirements } from "@/modules/financing/application-income";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; field: string }> }) {
  const { id, field } = await params;
  const requirement = businessDocumentRequirements.find((document) => document.field === field);
  if (!requirement || !z.uuid().safeParse(id).success) return documentError("Documento no encontrado.", 404);

  const access = await getTenantAccess("financing.read");
  if (!access.ok) {
    if (access.reason === "unauthenticated") return documentError("Inicia sesión para descargar el documento.", 401);
    if (access.reason === "unavailable") return documentError("No se pudo consultar la solicitud.", 503);
    return documentError("No tienes permiso para descargar este documento.", 403);
  }

  return businessDocumentResponse(access, id, field);
}
