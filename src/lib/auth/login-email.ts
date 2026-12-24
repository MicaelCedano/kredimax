/** Usuario o correo → correo de la cuenta. Compartido por el acceso web y la app móvil. */
export function resolveLoginEmail(identifier: string): string | null {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;
  if (normalized === "admin") {
    return (
      process.env.KREDIMAX_ADMIN_EMAIL?.trim() ||
      process.env.KREDIMAX_LOCAL_ADMIN_EMAIL?.trim() ||
      "admin@kredimax.com"
    );
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return normalized;
  }
  const clean = normalized.replace(/[^a-z0-9._-]/g, "");
  return clean ? `${clean}@kredimax.com` : null;
}
