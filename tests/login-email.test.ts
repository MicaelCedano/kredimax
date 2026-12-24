import { describe, expect, it } from "vitest";
import { resolveLoginEmail } from "@/lib/auth/login-email";

describe("resolveLoginEmail", () => {
  it("acepta correos y usuarios cortos", () => {
    expect(resolveLoginEmail("  Ana@Empresa.com ")).toBe("ana@empresa.com");
    expect(resolveLoginEmail("vendedor1")).toBe("vendedor1@kredimax.com");
  });
  it("rechaza entradas vacías o sin caracteres válidos", () => {
    expect(resolveLoginEmail("   ")).toBeNull();
    expect(resolveLoginEmail("@@")).toBeNull();
  });
});
