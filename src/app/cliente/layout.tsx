import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "KrediMax Cliente",
  description: "Consulta tu balance y tus pagos.",
  manifest: "/cliente.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "KrediMax", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
