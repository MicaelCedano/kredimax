"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient, isUserProvisioningConfigured } from "@/lib/supabase/admin";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { securityKeyState } from "@/modules/security-keys/catalog";

export type AccountActionState = { state: string } | null;
const value = (form: FormData, name: string) => typeof form.get(name) === "string" ? String(form.get(name)) : "";

export async function updateOwnProfile(_previous: AccountActionState, form: FormData): Promise<AccountActionState> {
  const parsed = z.string().trim().min(2).max(200).safeParse(value(form,"fullName"));
  if (!parsed.success) return {state:"invalid-name"};
  const client = await createSupabaseServerClient();
  const {data,error} = await client.auth.getUser();
  if (error || !data.user) redirect("/login");
  const updated = await client.auth.updateUser({data:{full_name:parsed.data}});
  if (updated.error) return {state:"save-error"};
  revalidatePath("/perfil");
  redirect("/perfil?estado=actualizado");
}

export async function changeOwnPassword(_previous: AccountActionState, form: FormData): Promise<AccountActionState> {
  const current = value(form,"currentPassword"), password = value(form,"password"), confirmation = value(form,"confirmation");
  if (!current || current.length>256 || password.length<12 || password.length>256 || password!==confirmation) return {state:"invalid-password"};
  if (current===password) return {state:"same-password"};
  const client = await createSupabaseServerClient();
  const {data,error} = await client.auth.getUser();
  if (error || !data.user?.email) redirect("/login");
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return {state:"unavailable"};
  const verifier=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  try {
    const verified=await verifier.auth.signInWithPassword({email:data.user.email,password:current});
    if (verified.error) return {state:verified.error.status && verified.error.status>=500 ? "unavailable" : "current-password-invalid"};
    if (verified.data.user?.id!==data.user.id) return {state:"current-password-invalid"};
    const updated=await verifier.auth.updateUser({password,current_password:current});
    if (updated.error) return {state:"password-save-error"};
  } finally {
    // This short-lived verification session never replaces the browser's cookies.
    await verifier.auth.signOut({scope:"local"});
  }
  await client.auth.signOut({scope:"local"});
  redirect("/login?error=password-updated");
}

const userSchema=z.object({
  fullName:z.string().trim().min(2).max(200),
  email:z.string().trim().min(2).max(254).transform(s => {
    const val = s.toLowerCase();
    return val.includes("@") ? val : `${val.replace(/[^a-z0-9._-]/g, "")}@kredimax.com`;
  }),
  password:z.string().min(6).max(256),confirmation:z.string(),branchId:z.union([z.string().uuid(), z.literal("")]),
  role:z.enum(["tenant_admin","sales","branch_manager","cashier","collections","auditor","mdm_operator"]),
}).refine(s=>s.password===s.confirmation);

export async function createTenantUser(_previous: AccountActionState, form: FormData): Promise<AccountActionState> {
  const access=await getTenantAccess("tenant.manage");
  if (!access.ok || access.membership.role!=="tenant_admin") return {state:"forbidden"};
  const parsed=userSchema.safeParse(Object.fromEntries(["fullName","email","password","confirmation","branchId","role"].map(name=>[name,value(form,name)])));
  if (!parsed.success) return {state:"invalid-user"};
  const branchId = parsed.data.role === "tenant_admin" ? null : parsed.data.branchId;
  if (branchId !== null) {
    if (!branchId) return {state:"invalid-branch"};
    const branch=await access.supabase.from("branches").select("id").eq("id",branchId).eq("tenant_id",access.membership.tenant_id).eq("active",true).maybeSingle();
    if (branch.error) return {state:"unavailable"};
    if (!branch.data) return {state:"invalid-branch"};
  }
  if (!isUserProvisioningConfigured()) return {state:"not-configured"};
  // El alta usa la credencial del servidor, que la base no asocia a nadie: la llave se exige antes.
  const authorized=await access.supabase.rpc("authorize_sensitive_action",{p_tenant_id:access.membership.tenant_id,p_action:"users.manage"});
  if (authorized.error) return {state:securityKeyState(authorized.error) ?? "unavailable"};
  const admin=createSupabaseAdminClient();
  const rawEmailInput = value(form, "email").trim();
  const metadata: Record<string, string> = { full_name: parsed.data.fullName };
  if (!rawEmailInput.includes("@")) {
    metadata.username = rawEmailInput.toLowerCase();
  }
  const created=await admin.auth.admin.createUser({email:parsed.data.email,password:parsed.data.password,email_confirm:true,
    user_metadata:metadata,app_metadata:{kredimax_created_for_tenant:access.membership.tenant_id,kredimax_created_by:access.userId}});
  if (created.error || !created.data.user) return {state:created.error?.code==="email_exists" || created.error?.code==="user_already_exists" ? "email-exists" : "user-save-error"};
  const userId=created.data.user.id;
  const provisioned=await admin.rpc("provision_tenant_user",{p_tenant_id:access.membership.tenant_id,p_actor_id:access.userId,p_user_id:userId,p_role:parsed.data.role,p_branch_id:branchId});
  if (provisioned.error) {
    // A lost response may follow a commit. Never delete an account with a membership.
    const existing=await admin.from("tenant_memberships").select("id,tenant_id,branch_id,role").eq("user_id",userId).maybeSingle();
    if (existing.data?.tenant_id===access.membership.tenant_id && existing.data.branch_id===branchId && existing.data.role===parsed.data.role) {
      revalidatePath("/usuarios"); redirect("/usuarios?estado=creado");
    }
    if (existing.error || existing.data || !provisioned.error.code) return {state:"provisioning-uncertain"};
    const cleanup=await admin.auth.admin.deleteUser(userId);
    if (cleanup.error) return {state:"provisioning-uncertain"};
    return {state:"user-save-error"};
  }
  revalidatePath("/usuarios");
  redirect("/usuarios?estado=creado");
}

export async function deleteTenantUser(_previous: AccountActionState, form: FormData): Promise<AccountActionState> {
  const access=await getTenantAccess("tenant.manage");
  if (!access.ok || access.membership.role!=="tenant_admin") return {state:"forbidden"};
  const membershipId=z.string().uuid().safeParse(value(form,"membershipId"));
  if (!membershipId.success) return {state:"invalid"};
  if (!isUserProvisioningConfigured()) return {state:"not-configured"};
  const admin=createSupabaseAdminClient();
  const target=await admin.from("tenant_memberships").select("id,user_id,role,status,branch_id").eq("id",membershipId.data).eq("tenant_id",access.membership.tenant_id).maybeSingle();
  if (target.error) return {state:"unavailable"};
  if (!target.data) return {state:"not-found"};
  if (target.data.user_id===access.userId) return {state:"self"};
  const others=await admin.from("tenant_memberships").select("id",{count:"exact",head:true}).eq("user_id",target.data.user_id).neq("id",target.data.id);
  if (others.error) return {state:"unavailable"};
  // Suspending goes through the locked RPC, which atomically refuses to remove the last active administrator.
  const setStatus=(status:string)=>access.supabase.rpc("manage_tenant_membership",{p_membership_id:target.data!.id,p_role:target.data!.role,p_branch_id:target.data!.branch_id,p_status:status});
  const restore=async()=>{
    const restored=await setStatus("active");
    // Con la llave exigida, la autorización ya se gastó al suspender: el servidor deshace su propio paso.
    if (!securityKeyState(restored.error)) return;
    const undone=await admin.from("tenant_memberships").update({status:"active"}).eq("id",target.data!.id);
    if (!undone.error) await admin.from("audit_logs").insert({tenant_id:access.membership.tenant_id,actor_id:access.userId,action:"membership.updated",entity_type:"tenant_membership",entity_id:target.data!.id,
      metadata:{targetUser:target.data!.user_id,before:{status:"suspended"},after:{status:"active"},reason:"delete_not_completed"}});
  };
  const wasActive=target.data.status==="active";
  if (!wasActive) {
    // Sin suspensión previa, nada en la base pediría la llave: se exige aquí.
    const authorized=await access.supabase.rpc("authorize_sensitive_action",{p_tenant_id:access.membership.tenant_id,p_action:"users.manage"});
    if (authorized.error) return {state:securityKeyState(authorized.error) ?? "unavailable"};
  }
  if (wasActive) {
    const suspended=await setStatus("suspended");
    if (suspended.error) return {state:securityKeyState(suspended.error) ?? (suspended.error.message.includes("FORBIDDEN") ? "forbidden" : suspended.error.message.includes("LAST_ADMIN_KEY") ? "last-admin-key" : "last-admin")};
  }
  if ((others.count ?? 0)>0) {
    // The account also works for other companies: only remove access to this one.
    const removed=await admin.from("tenant_memberships").delete().eq("id",target.data.id);
    if (removed.error) { if (wasActive) await restore(); return {state:"unavailable"}; }
  } else {
    // Accounts that own financial history are protected by foreign keys: the delete fails and nothing is lost.
    const removed=await admin.auth.admin.deleteUser(target.data.user_id);
    if (removed.error) { if (wasActive) await restore(); return {state:"has-history"}; }
  }
  revalidatePath("/usuarios");
  redirect("/usuarios?estado=eliminado");
}
