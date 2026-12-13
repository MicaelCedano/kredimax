import { getMobileAccess, mobileAccessError, mobileJson } from "@/lib/mobile/access.server";

export const runtime = "nodejs";

type Quote = {
  applicant?: { customerName?: string };
  device?: { brand?: string; model?: string };
  salePrice?: string; fixedInstallment?: string; frequency?: string; installmentCount?: number; termMonths?: number;
};

export async function GET(request: Request) {
  const access = await getMobileAccess(request, "financing.approve");
  if (!access.ok) return mobileAccessError(access.reason);
  const { data, error } = await access.supabase.from("credit_applications")
    .select("id,status,created_at,created_by_name,quote_snapshot,requested_amount")
    .eq("tenant_id", access.membership.tenant_id)
    .in("status", ["pending", "documents_requested"])
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return mobileJson({ error: "No se pudieron cargar las solicitudes." }, 503);
  return mobileJson({
    items: (data ?? []).map((row) => {
      const quote = (row.quote_snapshot ?? {}) as Quote;
      return {
        id: row.id,
        status: row.status,
        createdAt: row.created_at,
        sellerName: row.created_by_name,
        customerName: quote.applicant?.customerName ?? "Cliente",
        device: [quote.device?.brand, quote.device?.model].filter(Boolean).join(" ") || "Equipo",
        salePrice: quote.salePrice ?? row.requested_amount,
        installment: quote.fixedInstallment ?? null,
        frequency: quote.frequency ?? null,
        installmentCount: quote.installmentCount ?? null,
      };
    }),
  });
}
