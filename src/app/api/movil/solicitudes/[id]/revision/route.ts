import { z } from "zod";
import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";
import { reviewApplication, type ReviewOutcome } from "@/modules/financing/review";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

const schema = z.object({
  decision: z.enum(["approved", "rejected", "documents_requested"]),
  notes: z.string().trim().max(2000).default(""),
  additionalChargeCategory: z.string().trim().max(100).default(""),
  additionalChargeBasis: z.string().trim().max(1000).default(""),
  additionalChargeAttested: z.boolean().default(false),
});

const messages: Record<Exclude<ReviewOutcome, "ok">, [number, string]> = {
  "not-found": [404, "Solicitud no encontrada."],
  "review-invalid": [400, "Revisa los datos de la decisión."],
  "review-note-required": [422, "Escribe una nota para rechazar o pedir documentos."],
  "additional-charge-approval-required": [422, "El ajuste propuesto requiere categoría, soporte y confirmación expresa."],
  "recovery-review-required": [422, "No se puede aprobar: la recuperación estimada no llega a la meta configurada."],
  "device-not-in-inventory": [422, "No se puede aprobar todavía: el equipo no está en el inventario. Regístralo desde la web."],
  // La app muestra este texto tal cual; en Chrome del teléfono la llave se lee por NFC o USB.
  "security-key-required": [403, "Esta aprobación necesita tu llave de seguridad. Entra a kredimax.com.do desde el navegador y apruébala ahí."],
  "review-error": [409, "No se pudo registrar la decisión. Puede que otra persona ya la haya revisado."],
};

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (!validId(id)) return mobileJson({ error: "Solicitud no encontrada." }, 404);
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: "Revisa los datos de la decisión." }, 400);
  const outcome = await reviewApplication(access.supabase, access.membership.tenant_id, { applicationId: id, ...parsed.data });
  if (outcome === "ok") return mobileJson({ ok: true, decision: parsed.data.decision });
  const [status, error] = messages[outcome];
  return mobileJson({ error, reason: outcome }, status);
}
