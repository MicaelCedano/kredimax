import { describe, expect, it } from "vitest";
import { isApkApp, parseBuild, parseManifest, publicVersions, storedFileName, tokensMatch } from "../src/lib/app-downloads/apk-catalog";

describe("apk catalog", () => {
  it("accepts only the known apps", () => {
    expect(isApkApp("adm")).toBe(true);
    expect(isApkApp("cliente")).toBe(true);
    expect(isApkApp("constructor")).toBe(false);
    expect(isApkApp("../adm")).toBe(false);
  });

  it("parses build numbers strictly", () => {
    expect(parseBuild("21")).toBe(21);
    expect(parseBuild("0")).toBeNull();
    expect(parseBuild("-3")).toBeNull();
    expect(parseBuild("2.5")).toBeNull();
    expect(parseBuild("21abc")).toBeNull();
    expect(parseBuild(null)).toBeNull();
  });

  it("drops manifest entries whose file name was not generated here", () => {
    const manifest = parseManifest({
      adm: { build: 21, file: storedFileName("adm", 21), size: 10, sha256: "aa", publishedAt: "2026-12-31T00:00:00.000Z" },
      cliente: { build: 13, file: "../../etc/passwd", size: 1 },
      otra: { build: 1, file: "otra-1.apk" },
    });
    expect(manifest.adm?.build).toBe(21);
    expect(manifest.cliente).toBeUndefined();
    expect(Object.keys(manifest)).toEqual(["adm"]);
  });

  it("publishes versions with download paths and no internal file names", () => {
    const versions = publicVersions(parseManifest({ adm: { build: 21, file: "adm-21.apk", size: 10, sha256: "aa", publishedAt: "x" } }));
    expect(versions).toEqual({ adm: { build: 21, path: "/descargas/adm", size: 10, sha256: "aa", publishedAt: "x" } });
  });

  it("requires a long upload token and an exact match", () => {
    const token = "k".repeat(40);
    expect(tokensMatch(token, token)).toBe(true);
    expect(tokensMatch(token, `${token}x`)).toBe(false);
    expect(tokensMatch(token, "")).toBe(false);
    expect(tokensMatch("corto", "corto")).toBe(false);
  });
});
