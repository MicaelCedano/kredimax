import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/ui/brand-logo";
import { getPortalSession } from "@/lib/portal/auth.server";
import { PortalLoginForm } from "../forms";

export const metadata = { title: "KrediMax Cliente" };

export default async function PortalLoginPage() {
  const session = await getPortalSession();
  if (session) redirect(session.mustChange ? "/cliente/clave" : "/cliente");
  return <main id="main-content" tabIndex={-1} className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
    <section className="km-panel w-full max-w-[440px] p-6 sm:p-9">
      <div className="flex justify-center"><BrandLogo className="!w-[200px] max-w-full"/></div>
      <h1 className="mt-7 text-center text-2xl font-bold tracking-tight text-ink">Mi cuenta</h1>
      <p className="mt-2 text-center text-sm leading-6 text-muted">Consulta tu balance y tus pagos.</p>
      <PortalLoginForm/>
    </section>
  </main>;
}
