"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";

const schema = z.object({
  customerId: z.string().uuid(),
  kind: z.enum(["call", "whatsapp", "visit", "note"]),
  note: z.string().trim().min(1).max(500),
  followUpDate: z.union([z.literal(""), z.iso.date()]),
});

export async function recordCollectionActivity(_previous: { state: string } | null, formData: FormData): Promise<{ state: string } | null> {
  const access = await getTenantAccess("payments.record");
  if (!access.ok) {
    if (access.reason === "unauthenticated") redirect("/login");
    return { state: "forbidden" };
  }
  const parsed = schema.safeParse(Object.fromEntries(["customerId", "kind", "note", "followUpDate"].map((key) => [key, String(formData.get(key) ?? "")])));
  if (!parsed.success) return { state: "invalid" };
  const { customerId, kind, note, followUpDate } = parsed.data;
  const { data, error } = await access.supabase.rpc("record_collection_activity", {
    p_tenant_id: access.membership.tenant_id, p_customer_id: customerId, p_kind: kind, p_note: note, p_follow_up: followUpDate || null,
  });
  if (error) return { state: "save-error" };
  if (data !== "saved") return { state: String(data) };
  revalidatePath("/cobros");
  revalidatePath(`/clientes/${customerId}`);
  redirect(`/clientes/${customerId}?gestion=guardada#gestiones`);
}
