import type { Resumen } from "./model";
const origin = "https://app.kredimax.com.do";
/** Páginas públicas que Google Play exige enlazar desde la app. */
export const enlaces = {
  privacidad: origin + "/privacidad/app-clientes",
  eliminarCuenta: origin + "/eliminar-cuenta",
};
export class ErrorPortal extends Error {
  readonly status: number;
  readonly reason?: string;
  constructor(message: string, status = 0, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}
async function solicitud<T>(
  path: string,
  token?: string,
  body?: object,
): Promise<T> {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), 18000);
  try {
    const res = await fetch(origin + "/api/cliente/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: control.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data)
      throw new ErrorPortal(
        data?.error || "El servicio no está disponible. Inténtalo más tarde.",
        res.status,
        data?.reason,
      );
    return data;
  } catch (err) {
    if (err instanceof ErrorPortal) throw err;
    throw new ErrorPortal(
      "No pudimos conectar con KrediMax. Revisa tu conexión e inténtalo otra vez.",
    );
  } finally {
    clearTimeout(timer);
  }
}
export const api = {
  login: (cedula: string, password: string) =>
    solicitud<{ token: string; mustChange: boolean }>("login", undefined, {
      cedula,
      password,
    }),
  resumen: (token: string) => solicitud<Resumen>("resumen", token),
  clave: (token: string, current: string, next: string) =>
    solicitud("clave", token, { current, next }),
  salir: (token: string) => solicitud("salir", token, {}),
  async enlace(token: string, id: string) {
    const { url } = await solicitud<{ url: string }>(
      "recibos/" + encodeURIComponent(id) + "/enlace",
      token,
      {},
    );
    if (!url.startsWith(origin + "/api/cliente/recibo?t="))
      throw new ErrorPortal("El enlace del recibo no es válido.");
    return url;
  },
};
