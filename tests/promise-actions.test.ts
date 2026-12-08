import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTenantAccess, rpc, revalidatePath, redirect } = vi.hoisted(() => ({ getTenantAccess: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/security/tenant-access", () => ({ getTenantAccess }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect }));
import { recordPaymentPromise } from "@/modules/customers/promise-actions";

const customerId = "21000000-0000-4000-8000-000000000001";
function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ customerId, amount: "1,500.00", promisedDate: "2026-12-15", note: "Quincena", ...overrides })) data.set(key, value);
  return data;
}

describe("payment promise action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTenantAccess.mockResolvedValue({ ok: true, membership: { tenant_id: "session-tenant" }, supabase: { rpc } });
    rpc.mockResolvedValue({ data: "saved", error: null });
  });
  it("rejects a user without permission before saving", async () => {
    getTenantAccess.mockResolvedValue({ ok: false, reason: "forbidden" });
    expect(await recordPaymentPromise(null, form())).toEqual({ state: "forbidden" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each<[string, string]>([["amount", "1.001"], ["amount", "-5"], ["promisedDate", "2026-02-30"], ["customerId", "x"], ["note", "x".repeat(501)]])("rejects malformed %s", async (key, value) => {
    expect(await recordPaymentPromise(null, form({ [key]: value }))).toEqual({ state: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("uses the session company and returns to the customer after saving", async () => {
    await recordPaymentPromise(null, form({ tenantId: "forged" }));
    expect(getTenantAccess).toHaveBeenCalledWith("payments.record");
    expect(rpc).toHaveBeenCalledWith("record_payment_promise", { p_tenant_id: "session-tenant", p_customer_id: customerId, p_amount: "1500.00", p_date: "2026-12-15", p_note: "Quincena" });
    expect(redirect).toHaveBeenCalledWith(`/clientes/${customerId}?promesa=guardada#promesas`);
  });
  it("reports a rule rejection without redirecting", async () => {
    rpc.mockResolvedValue({ data: "exceeds_balance", error: null });
    expect(await recordPaymentPromise(null, form())).toEqual({ state: "exceeds_balance" });
    expect(redirect).not.toHaveBeenCalled();
  });
});
