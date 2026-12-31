const publicAuthRoutes = new Set(["/login", "/login/recover", "/auth/callback"]);
const publicInfoRoutes = new Set(["/acerca", "/privacidad", "/condiciones"]);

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

// Descarga de las apps Android y su versión: públicas para el QR y el aviso de actualización de ADM.
// La subida (/api/apps/subir) se autentica con su propio token y no pasa por proxy.ts.
const appDownloadRoutes = new Set(["/descargas/adm", "/descargas/cliente", "/api/apps/version", "/api/apps/subir"]);

export function isAppDownloadRoute(pathname: string): boolean {
  return appDownloadRoutes.has(pathname);
}

export function isPublicRoute(pathname: string): boolean {
  return isPortalRoute(pathname) || isPublicAuthRoute(pathname) || publicInfoRoutes.has(pathname) || isMobileApiRoute(pathname) || isAppDownloadRoute(pathname);
}
