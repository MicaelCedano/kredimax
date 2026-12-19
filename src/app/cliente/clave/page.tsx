import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/ui/brand-logo";
import { getPortalSession } from "@/lib/portal/auth.server";
import { PortalPasswordForm } from "../forms";

export const metadata = { title: "Cambiar clave | KrediMax Cliente" };

export default async function PortalPasswordPage() {
  const session = await getPortalSession();
  if (!session) redirect("/cliente/entrar");
  return <main id="main-content" tabIndex={-1} className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
    <section className="km-panel w-full max-w-[440px] p-6 sm:p-9">
      <div className="flex justify-center"><BrandLogo className="!w-[200px] max-w-full"/></div>
      <h1 className="mt-7 text-center text-2xl font-bold tracking-tight text-ink">{session.mustChange ? "Crea tu clave" : "Cambiar clave"}</h1>
      <p className="mt-2 text-center text-sm leading-6 text-muted">{session.mustChange ? "Por tu seguridad, cambia la clave inicial antes de continuar." : "Elige una clave nueva para tu cuenta."}</p>
      <PortalPasswordForm first={session.mustChange}/>
      {!session.mustChange && <Link href="/cliente" className="mt-5 block text-center text-sm font-medium text-accent">Volver</Link>}
    </section>
  </main>;
}
