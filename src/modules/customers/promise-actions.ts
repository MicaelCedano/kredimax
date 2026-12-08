"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTenantAccess } from "@/lib/security/tenant-access";

const schema = z.object({
  customerId: z.string().uuid(),
  amount: z.string().trim().transform((value) => value.replace(/,/g, "")).pipe(z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/)),
  promisedDate: z.iso.date(),
  note: z.string().trim().max(500),
});

export async function recordPaymentPromise(_previous: { state: string } | null, formData: FormData): Promise<{ state: string } | null> {
  const access = await getTenantAccess("payments.record");
  if (!access.ok) {
    if (access.reason === "unauthenticated") redirect("/login");
    return { state: "forbidden" };
  }
  const parsed = schema.safeParse(Object.fromEntries(["customerId", "amount", "promisedDate", "note"].map((key) => [key, String(formData.get(key) ?? "")])));
  if (!parsed.success) return { state: "invalid" };
  const { customerId, amount, promisedDate, note } = parsed.data;
  const { data, error } = await access.supabase.rpc("record_payment_promise", {
    p_tenant_id: access.membership.tenant_id, p_customer_id: customerId, p_amount: amount, p_date: promisedDate, p_note: note,
  });
  if (error) return { state: "save-error" };
  if (data !== "saved") return { state: String(data) };
  revalidatePath("/cobros");
  revalidatePath(`/clientes/${customerId}`);
  redirect(`/clientes/${customerId}?promesa=guardada#promesas`);
}
