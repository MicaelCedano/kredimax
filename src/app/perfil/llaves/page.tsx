import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { Feedback } from "@/components/ui/feedback";
import { getMemberAccess } from "@/lib/security/tenant-access";
import { OwnKeysPanel, PolicyPanel, TeamKeysPanel, type KeyRow, type TeamMember } from "@/modules/security-keys/panels";
import { recommendedActionKeys } from "@/modules/security-keys/catalog";
import { relyingParty } from "@/modules/security-keys/relying-party";

type Overview = { enforced: boolean; actions: string[] | null; keys: KeyRow[]; team?: TeamMember[] };

const notices: Record<string, string> = {
  registrada: "Llave registrada. Usa «Probar» para comprobar que funciona.",
  eliminada: "La llave se eliminó.",
  guardada: "Cambios guardados. La llave no se está exigiendo.",
  activada: "Listo: desde ahora las acciones marcadas piden la llave de seguridad.",
};

export default async function SecurityKeysPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const [{ estado }, access] = await Promise.all([searchParams, getMemberAccess()]);
  if (!access.ok && access.reason === "unauthenticated") redirect("/login");
  const { data, error } = access.ok ? await access.supabase.rpc("security_key_overview", { p_tenant_id: access.membership.tenant_id }) : { data: null, error: true };
  const overview = data as Overview | null;
  const isAdmin = access.ok && access.membership.role === "tenant_admin";

  return <div className="min-h-screen bg-canvas"><Sidebar/><Topbar/><main id="main-content" tabIndex={-1} className="km-main px-4 pb-10 pt-7 sm:px-7 lg:ml-[244px]">
    <Link href={isAdmin ? "/configuracion" : "/perfil"} className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-accent"><ArrowLeft size={15} aria-hidden/>{isAdmin ? "Volver a Configuración" : "Volver a Mi perfil"}</Link>
    <div className="mb-7"><h1 className="km-page-title">Llaves de seguridad</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Una llave física, como la YubiKey, confirma que eres tú antes de una acción delicada. Entrar a KrediMax sigue igual: con tu usuario y contraseña.</p></div>
    {estado && notices[estado] && <Feedback tone="success" className="mb-5 max-w-3xl">{notices[estado]}</Feedback>}
    {error || !overview ? <Feedback tone="warning">No se pudieron consultar las llaves. Recarga la página para volver a intentar.</Feedback> :
      <div className="max-w-3xl space-y-5">
        <OwnKeysPanel keys={overview.keys} rpId={relyingParty().rpId} enforced={overview.enforced}/>
        {isAdmin && overview.team && access.ok && <>
          <PolicyPanel key={`${overview.enforced}-${overview.actions?.join()}`} enforced={overview.enforced} actions={overview.actions ?? recommendedActionKeys} ownKeys={overview.keys.length} withoutKey={overview.team.filter((member) => !member.keys.length).map((member) => member.name)}/>
          <TeamKeysPanel team={overview.team.filter((member) => member.userId !== access.userId)}/>
        </>}
      </div>}
  </main></div>;
}
