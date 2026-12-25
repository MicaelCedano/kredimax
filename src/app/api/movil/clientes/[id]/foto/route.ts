import { z } from "zod";
import { getMobileAccess, mobileAccessError, mobileJson, noStore } from "@/lib/mobile/access.server";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return mobileJson({ error: "Foto no encontrada." }, 404);
  const access = await getMobileAccess(request, "customers.read");
  if (!access.ok) return mobileAccessError(access.reason, "Tu rol no tiene permiso para consultar clientes.");
  const { data, error } = await access.supabase.from("customer_photos").select("image_data")
    .eq("tenant_id", access.membership.tenant_id).eq("customer_id", id).maybeSingle();
  if (error) return mobileJson({ error: "No se pudo consultar la foto." }, 503);
  if (!data) return mobileJson({ error: "Foto no encontrada." }, 404);
  const bytes = Buffer.from(String(data.image_data).replace(/^\\x/, ""), "hex");
  return new Response(new Uint8Array(bytes), { headers: { ...noStore, "Content-Type": "image/webp", "Content-Length": String(bytes.length) } });
}
