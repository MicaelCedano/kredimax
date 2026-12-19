import { describe, expect, it } from "vitest";
import { hashPassword, initialPassword, normalizeCedula, validateNewPassword, verifyPassword } from "../src/lib/portal/credentials";

describe("portal credentials", () => {
  it("normalizes a cédula with dashes and rejects wrong lengths", () => {
    expect(normalizeCedula("001-1234567-8")).toBe("00112345678");
    expect(normalizeCedula("123")).toBeNull();
  });
  it("uses the last 4 digits as initial password", () => {
    expect(initialPassword("00112345678")).toBe("5678");
  });
  it("hashes and verifies passwords", () => {
    const stored = hashPassword("5678");
    expect(verifyPassword("5678", stored)).toBe(true);
    expect(verifyPassword("5679", stored)).toBe(false);
    expect(hashPassword("5678")).not.toBe(stored);
  });
  it("rejects weak new passwords", () => {
    const c = "00112345678";
    expect(validateNewPassword("short", c)).toMatch(/8/);
    expect(validateNewPassword(c, c)).toMatch(/cédula/);
    expect(validateNewPassword("11111111", c)).toMatch(/obvia/);
    expect(validateNewPassword("miClave2026", c)).toBeNull();
  });
});
