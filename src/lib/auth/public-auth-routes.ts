const publicAuthRoutes = new Set(["/login", "/login/recover", "/auth/callback"]);
const publicInfoRoutes = new Set(["/acerca", "/privacidad", "/condiciones"]);

export function isPublicAuthRoute(pathname: string): boolean {
  return publicAuthRoutes.has(pathname);
}

// La API de la app móvil se autentica sola con un token Bearer (no usa cookies).
export function isMobileApiRoute(pathname: string): boolean {
  return pathname === "/api/movil" || pathname.startsWith("/api/movil/");
}

export function isPublicRoute(pathname: string): boolean {
  return isPublicAuthRoute(pathname) || publicInfoRoutes.has(pathname) || isMobileApiRoute(pathname);
}
