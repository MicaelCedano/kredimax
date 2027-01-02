// Servidor simulado con datos inventados. Solo para la prueba en el emulador.
import { createServer } from "node:http";
let informe = {};
let vence = "2027-01-01", saldo = 2000, caido = false, consultas = 0;
const json = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/control") {
    const q = url.searchParams;
    if (q.has("vence")) vence = q.get("vence");
    if (q.has("saldo")) saldo = Number(q.get("saldo"));
    if (q.has("caido")) caido = q.get("caido") === "1";
    return json(res, 200, { vence, saldo, caido, consultas });
  }
  if (url.pathname === "/informe") {
    if (req.method === "GET") return json(res, 200, informe);
    let b = ""; req.on("data", (x) => (b += x)).on("end", () => { informe = JSON.parse(b); console.log("informe", b); json(res, 200, {}); });
    return;
  }
  console.log(new Date().toISOString(), req.method, url.pathname);
  if (caido) return json(res, 503, { error: "caído" });
  if (url.pathname === "/api/cliente/login") return json(res, 200, { token: "prueba", mustChange: false });
  if (url.pathname === "/api/cliente/salir") return json(res, 200, { ok: true });
  if (url.pathname === "/api/cliente/resumen") {
    consultas++;
    const otra = new Date(Date.parse(vence) + 30 * 86400000).toISOString().slice(0, 10);
    const cuota = (sequence, dueDate, remaining) => ({ sequence, dueDate, due: 2000, paid: 2000 - remaining, remaining, state: remaining ? "pending" : "paid" });
    return json(res, 200, {
      name: "Cliente Prueba", remaining: 4000, lateFees: 0, payments: [],
      loans: [{ id: "prestamo-1", device: "Equipo de prueba", contractNumber: "KM-PRUEBA", paidCount: 0, installmentCount: 2, remaining: 4000,
        installments: [cuota(1, vence, saldo), cuota(2, otra, 2000)] }],
      pay: { whatsapp: "10000000000", display: "000-000-0000" },
      profile: { name: "Cliente Prueba", cedula: "000-0000000-0", phone: null, address: null, seller: null, since: "2026-01-01T12:00:00Z", level: null },
    });
  }
  json(res, 404, { error: "no existe" });
}).listen(8787, () => console.log("listo"));
