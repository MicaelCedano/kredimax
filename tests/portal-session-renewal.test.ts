import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
const { createSupabaseAdminClient } = vi.hoisted(() => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient }));

import { requirePortalToken } from "@/lib/portal/api.server";
import { renewPortalSession } from "@/lib/portal/auth.server";
import { hashToken } from "@/lib/portal/credentials";

const DAY = 86400000;
type Row = { token_hash: string; customer_id: string; expires_at: string };
let sessions: Row[];
let fail = false;

/** Cliente de Supabase en memoria: solo lo que usan estas funciones. */
function client() {
  return {
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      let patch: Partial<Row> | null = null;
      const rows = () => sessions.filter((row) => filters.every((ok) => ok(row)));
      const query = {
        select: () => query,
        update: (value: Partial<Row>) => { patch = value; return query; },
        eq: (key: keyof Row, value: string) => { if (table === "customer_portal_sessions") filters.push((row) => row[key] === value); return query; },
        gt: (key: keyof Row, value: string) => { filters.push((row) => row[key] > value); return query; },
        lt: (key: keyof Row, value: string) => { filters.push((row) => row[key] < value); return query; },
        maybeSingle: async () => ({
          data: table === "customers" ? { id: "c1", tenant_id: "t1", full_name: "Cliente Prueba", identity_number: "00000000000" }
            : table === "customer_portal_accounts" ? { must_change: false } : rows()[0] ?? null,
        }),
        then: (resolve: (value: { error: null }) => void, reject: (error: Error) => void) => {
          if (fail) return reject(new Error("sin conexión"));
          if (patch) for (const row of rows()) Object.assign(row, patch);
          resolve({ error: null });
        },
      };
      return query;
    },
  };
}

const now = Date.now();
const add = (token: string, days: number) => sessions.push({ token_hash: hashToken(token), customer_id: "c1", expires_at: new Date(now + days * DAY).toISOString() });
const left = (token: string) => (Date.parse(sessions.find((row) => row.token_hash === hashToken(token))!.expires_at) - now) / DAY;
const request = (token: string) => new Request("https://example.test/api/cliente/resumen", { headers: { authorization: `Bearer ${token}` } });

beforeEach(() => { sessions = []; fail = false; createSupabaseAdminClient.mockImplementation(client); });

describe("sesión de la app de clientes", () => {
  it("usarla la deja otra vez con 14 días, sin tocar las demás", async () => {
    add("mia", 2); add("otra", 2);
    expect((await requirePortalToken(request("mia"))).session?.customerId).toBe("c1");
    expect(left("mia")).toBeCloseTo(14, 2);
    expect(left("otra")).toBeCloseTo(2, 2);
  });

  it("una sesión vencida o desconocida no revive", async () => {
    add("vencida", -0.01);
    expect((await requirePortalToken(request("vencida"))).session).toBeNull();
    await renewPortalSession("vencida", now);
    expect(left("vencida")).toBeCloseTo(-0.01, 3);
    expect((await requirePortalToken(request("nadie"))).session).toBeNull();
  });

  it("no escribe otra vez el mismo día", async () => {
    add("mia", 13.5);
    await renewPortalSession("mia", now);
    expect(left("mia")).toBeCloseTo(13.5, 3);
  });

  it("si no se puede renovar, la consulta sigue", async () => {
    add("mia", 2); fail = true;
    expect((await requirePortalToken(request("mia"))).session?.customerId).toBe("c1");
  });
});
