const publicAuthRoutes = new Set(["/login", "/login/recover", "/auth/callback"]);
const publicInfoRoutes = new Set(["/acerca", "/privacidad", "/privacidad/app-clientes", "/condiciones", "/eliminar-cuenta"]);

export function isPublicAuthRoute(pathname: string): boolean {
  return publicAuthRoutes.has(pathname);
}

// La API de la app móvil se autentica sola con un token Bearer (no usa cookies).
export function isMobileApiRoute(pathname: string): boolean {
  return pathname === "/api/movil" || pathname.startsWith("/api/movil/");
}

// El portal de clientes (/cliente) usa su propia sesión por cookie, no la de Supabase Auth.
export function isPortalRoute(pathname: string): boolean {
  return pathname === "/api/cliente" || pathname.startsWith("/api/cliente/") || pathname === "/cliente" || pathname.startsWith("/cliente/") || pathname === "/cliente.webmanifest";
}

export function isPublicRoute(pathname: string): boolean {
  return isPortalRoute(pathname) || isPublicAuthRoute(pathname) || publicInfoRoutes.has(pathname) || isMobileApiRoute(pathname);
}
