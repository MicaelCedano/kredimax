import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { MANAGE_KEYS_ACTION, SECURITY_KEY_CANCELLED, actionFromState, isProtectableAction, recommendedActionKeys, securityKeyState, sensitiveActionKeys } from "@/modules/security-keys/catalog";
import { registerSecurityKeyHost, withSecurityKey } from "@/modules/security-keys/client";
import { relyingParty } from "@/modules/security-keys/relying-party";

const sql = readFileSync(new URL("../drizzle/0127_security_keys.sql", import.meta.url), "utf8");

describe("security key catalog", () => {
  it("matches the actions and defaults enforced by the database", () => {
    const list = (pattern: RegExp) => [...(sql.match(pattern)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((match) => match[1]).sort();
    expect(list(/actions <@ ARRAY\[([\s\S]*?)\]/)).toEqual([...sensitiveActionKeys].sort());
    expect(list(/actions text\[\] NOT NULL DEFAULT ARRAY\[([\s\S]*?)\]/)).toEqual([...recommendedActionKeys].sort());
  });
  it("starts with the requirement turned off", () => expect(sql).toContain("enforced boolean NOT NULL DEFAULT false"));
  it("reads the action from the database error and ignores any other error", () => {
    expect(actionFromState(securityKeyState({ message: "SECURITY_KEY_REQUIRED:payments.reverse" }))).toBe("payments.reverse");
    expect(securityKeyState({ message: "FORBIDDEN" })).toBeNull();
    expect(securityKeyState(null)).toBeNull();
  });
  it("only authorizes known actions", () => {
    expect(isProtectableAction(MANAGE_KEYS_ACTION)).toBe(true);
    expect(isProtectableAction("toString")).toBe(false);
  });
});

describe("withSecurityKey", () => {
  const form = new FormData();
  it("runs the action once and never prompts while the requirement is off", async () => {
    const prompt = vi.fn(); const release = registerSecurityKeyHost(prompt);
    const action = vi.fn().mockResolvedValue({ state: "reversal-error" });
    expect(await withSecurityKey(action)(null, form)).toEqual({ state: "reversal-error" });
    expect(action).toHaveBeenCalledTimes(1); expect(prompt).not.toHaveBeenCalled();
    release();
  });
  it("prompts for the required action and resends the same form", async () => {
    const prompt = vi.fn().mockResolvedValue(true); const release = registerSecurityKeyHost(prompt);
    const action = vi.fn().mockResolvedValueOnce({ state: "security-key-required:payments.reverse" }).mockResolvedValueOnce(null);
    expect(await withSecurityKey(action)(null, form)).toBeNull();
    expect(prompt).toHaveBeenCalledWith("payments.reverse"); expect(action.mock.calls[1][1]).toBe(form);
    release();
  });
  it("does not repeat the action when the person cancels", async () => {
    const release = registerSecurityKeyHost(async () => false);
    const action = vi.fn().mockResolvedValue({ state: "security-key-required:payments.reverse" });
    expect(await withSecurityKey(action)(null, form)).toEqual({ state: SECURITY_KEY_CANCELLED });
    expect(action).toHaveBeenCalledTimes(1);
    release();
  });
});

describe("relyingParty", () => {
  it("binds keys to the production domain unless configured", () => {
    expect(relyingParty({})).toMatchObject({ rpId: "kredimax.com.do", origins: ["https://kredimax.com.do", "https://www.kredimax.com.do"] });
    expect(relyingParty({ SECURITY_KEY_RP_ID: "localhost", SECURITY_KEY_ORIGINS: "http://localhost:3000" })).toMatchObject({ rpId: "localhost", origins: ["http://localhost:3000"] });
  });
});
