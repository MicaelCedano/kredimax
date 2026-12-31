import { test } from "node:test";
import assert from "node:assert/strict";
import { api } from "./api.ts";
test("contrato de acceso, clave, resumen y salida", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ok: true }),
  );
  await api.login("00000000000", "test");
  await api.clave("token", "test", "clave-ejemplo");
  await api.resumen("token");
  await api.salir("token");
  const calls = fetch.mock.calls.map((c) => c.arguments);
  assert.deepEqual(
    calls.map(([url, o]) => [
      url.split("/").pop(),
      o.method,
      o.headers.Authorization,
    ]),
    [
      ["login", "POST", undefined],
      ["clave", "POST", "Bearer token"],
      ["resumen", "GET", "Bearer token"],
      ["salir", "POST", "Bearer token"],
    ],
  );
  assert.deepEqual(JSON.parse(calls[0][1].body), {
    cedula: "00000000000",
    password: "test",
  });
  assert.deepEqual(JSON.parse(calls[1][1].body), {
    current: "test",
    next: "clave-ejemplo",
  });
});
test("recibos piden un enlace nuevo por POST y rechazan otro dominio", async (t) => {
  const url = "https://app.kredimax.com.do/api/cliente/recibo?t=abc";
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ url }),
  );
  assert.equal(await api.enlace("token", "p1"), url);
  const [path, options] = fetch.mock.calls[0].arguments;
  assert.equal(path, "https://app.kredimax.com.do/api/cliente/recibos/p1/enlace");
  assert.equal(options.method, "POST");
  assert.equal(options.headers.Authorization, "Bearer token");
  fetch.mock.mockImplementation(async () =>
    Response.json({ url: "https://example.org" }),
  );
  await assert.rejects(api.enlace("token", "p1"), /no es válido/);
});
test("distingue clave obligatoria, sesión vencida y fallo de conexión", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { reason: "must-change", error: "Cambia tu clave" },
      { status: 403 },
    ),
  );
  await assert.rejects(api.resumen("token"), {
    reason: "must-change",
    status: 403,
  });
  fetch.mock.mockImplementation(async () =>
    Response.json({ error: "Sesión vencida" }, { status: 401 }),
  );
  await assert.rejects(api.resumen("token"), { status: 401 });
  fetch.mock.mockImplementation(async () => {
    throw new Error();
  });
  await assert.rejects(api.resumen("token"), /conexión/);
});
