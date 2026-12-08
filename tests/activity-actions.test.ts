import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTenantAccess, rpc, revalidatePath, redirect } = vi.hoisted(() => ({ getTenantAccess: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/security/tenant-access", () => ({ getTenantAccess }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect }));
import { recordCollectionActivity } from "@/modules/customers/activity-actions";

const customerId = "21000000-0000-4000-8000-000000000001";
function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ customerId, kind: "call", note: "No contestó", followUpDate: "", ...overrides })) data.set(key, value);
  return data;
}

describe("collection activity action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTenantAccess.mockResolvedValue({ ok: true, membership: { tenant_id: "session-tenant" }, supabase: { rpc } });
    rpc.mockResolvedValue({ data: "saved", error: null });
  });
  it.each<[string, string]>([["kind", "sms"], ["note", "  "], ["followUpDate", "2026-02-30"], ["customerId", "x"]])("rejects malformed %s", async (key, value) => {
    expect(await recordCollectionActivity(null, form({ [key]: value }))).toEqual({ state: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("saves without a follow-up date using the session company", async () => {
    await recordCollectionActivity(null, form({ tenantId: "forged" }));
    expect(rpc).toHaveBeenCalledWith("record_collection_activity", { p_tenant_id: "session-tenant", p_customer_id: customerId, p_kind: "call", p_note: "No contestó", p_follow_up: null });
    expect(redirect).toHaveBeenCalledWith(`/clientes/${customerId}?gestion=guardada#gestiones`);
  });
});
