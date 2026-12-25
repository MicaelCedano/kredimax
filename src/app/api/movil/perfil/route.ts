import { z } from "zod";
import { bearerToken, getMobileMember, mobileAccessError, mobileClient, mobileJson } from "@/lib/mobile/access.server";
import { passwordProblem, replacePassword } from "@/modules/account/password.server";

export const runtime = "nodejs";
const messages = {
  "invalid-password": "Las contraseñas nuevas deben coincidir y tener entre 12 y 256 caracteres.", "same-password": "La contraseña nueva debe ser diferente de la actual.",
  "current-password-invalid": "La contraseña actual no es correcta.", "password-save-error": "No se pudo cambiar la contraseña. Intenta de nuevo.", unavailable: "No se pudo consultar el servicio. Intenta más tarde.",
} as const;

async function currentUser(request: Request) {
  const token = bearerToken(request);
  const { data, error } = token ? await mobileClient(token).auth.getUser(token) : { data: null, error: true };
  return error || !data?.user ? null : { user: data.user, token };
}

/** Datos del usuario y de su empresa, como /perfil en la web. No exige ningún permiso especial. */
export async function GET(request: Request) {
  const member = await getMobileMember(request);
  if (!member.ok) return mobileAccessError(member.reason);
  const current = await currentUser(request);
  if (!current) return mobileAccessError("unauthenticated");
  const { tenant_id: tenantId, branch_id: branchId, role } = member.membership;
  const [tenant, branch] = await Promise.all([
    member.supabase.from("tenants").select("name,legal_name").eq("id", tenantId).maybeSingle(),
    branchId ? member.supabase.from("branches").select("name").eq("id", branchId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const company = tenant.data?.name ?? "Sin empresa asignada";
  return mobileJson({
    email: current.user.email ?? "", name: String(current.user.user_metadata?.full_name ?? current.user.user_metadata?.name ?? ""), role, company, legalName: tenant.data?.legal_name || company,
    branch: role === "tenant_admin" ? branch.data ? `${branch.data.name} · Acceso a todas las sucursales` : "Todas las sucursales" : branch.data?.name ?? "Sin sucursal asignada",
  });
}

/** Cambia el nombre propio. */
export async function PATCH(request: Request) {
  const current = await currentUser(request);
  if (!current) return mobileAccessError("unauthenticated");
  const body = await request.json().catch(() => null) as { name?: unknown } | null;
  const name = z.string().trim().min(2).max(200).safeParse(body?.name);
  if (!name.success) return mobileJson({ error: "Escribe un nombre entre 2 y 200 caracteres." }, 400);
  // auth.updateUser exige una sesión con llave de renovación, que la app no envía: se usa el mismo servicio con su token.
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/user`, {
    method: "PUT", headers: { "Content-Type": "application/json", apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", Authorization: `Bearer ${current.token}` },
    body: JSON.stringify({ data: { full_name: name.data } }),
  }).catch(() => null);
  return response?.ok ? mobileJson({ ok: true, name: name.data }) : mobileJson({ error: "No se pudo guardar el nombre. Intenta de nuevo." }, 503);
}

/** Cambia la contraseña propia. Después hay que iniciar sesión otra vez. */
export async function POST(request: Request) {
  const current = await currentUser(request);
  if (!current?.user.email) return mobileAccessError("unauthenticated");
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const text = (key: string) => typeof body?.[key] === "string" ? body[key] as string : "";
  const problem = passwordProblem(text("current"), text("password"), text("confirmation"));
  if (problem) return mobileJson({ error: messages[problem] }, 400);
  const result = await replacePassword({ id: current.user.id, email: current.user.email }, text("current"), text("password"));
  // Nunca 401 aquí: la app lo tomaría como sesión vencida.
  return result === "updated" ? mobileJson({ ok: true }) : mobileJson({ error: messages[result] }, result === "current-password-invalid" ? 400 : 503);
}
