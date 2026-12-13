import "server-only";
import { createSupabaseAdminClient, isUserProvisioningConfigured } from "@/lib/supabase/admin";
import { isPushConfigured, sendPush } from "@/lib/mobile/fcm.server";

function money(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return `RD$ ${new Intl.NumberFormat("es-DO", { maximumFractionDigits: 0 }).format(number)}`;
}

/**
 * Avisa a quienes pueden aprobar (financing.approve) que llegó una solicitud nueva.
 * Nunca lanza: un fallo del aviso no debe afectar la creación de la solicitud.
 */
export async function notifyNewApplication(applicationId: string, tenantId: string): Promise<void> {
  try {
    if (!isPushConfigured() || !isUserProvisioningConfigured()) return;
    const admin = createSupabaseAdminClient();
    const { data: application } = await admin.from("credit_applications")
      .select("id,branch_id,requested_amount,quote_snapshot,created_by").eq("id", applicationId).eq("tenant_id", tenantId).maybeSingle();
    if (!application) return;

    const [{ data: permission }, { data: roles }] = await Promise.all([
      admin.from("permissions").select("id").eq("key", "financing.approve").maybeSingle(),
      admin.from("roles").select("id,key"),
    ]);
    if (!permission) return;
    const { data: grants } = await admin.from("role_permissions").select("role_id").eq("permission_id", permission.id);
    const grantedRoleIds = new Set((grants ?? []).map((grant) => grant.role_id));
    const roleKeys = (roles ?? []).filter((role) => grantedRoleIds.has(role.id)).map((role) => role.key);
    if (roleKeys.length === 0) return;

    const { data: members } = await admin.from("tenant_memberships").select("user_id,role,branch_id")
      .eq("tenant_id", tenantId).eq("status", "active").in("role", roleKeys);
    const userIds = (members ?? [])
      // Misma visibilidad que la RLS (can_read_application_creator): solo el admin ve todo; los demás, lo que ellos crearon.
      .filter((member) => member.role === "tenant_admin" || (member.user_id === application.created_by && (!member.branch_id || member.branch_id === application.branch_id)))
      .map((member) => member.user_id);
    if (userIds.length === 0) return;

    const { data: tokens } = await admin.from("mobile_push_tokens").select("token").eq("tenant_id", tenantId).in("user_id", userIds);
    if (!tokens?.length) return;

    const quote = application.quote_snapshot as { applicant?: { customerName?: string }; device?: { brand?: string; model?: string }; salePrice?: string };
    const device = [quote.device?.brand, quote.device?.model].filter(Boolean).join(" ");
    const body = [quote.applicant?.customerName ?? "Cliente", device, money(quote.salePrice ?? application.requested_amount)].filter(Boolean).join(" · ");
    const result = await sendPush(tokens.map((row) => row.token), { title: "Nueva solicitud de financiamiento", body, data: { applicationId } });
    if (result.invalidTokens.length) await admin.from("mobile_push_tokens").delete().in("token", result.invalidTokens);
  } catch {
    // El aviso es opcional; la lista de la app se actualiza igual al abrirla.
  }
}
