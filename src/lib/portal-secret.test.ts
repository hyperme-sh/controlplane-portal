import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { portalSecret } from "./portal-secret";

it("reads only the mounted file and reports missing secrets without their values", () => {
  const dir = mkdtempSync(join(tmpdir(), "portal-secrets-"));
  const env = { PORTAL_SECRETS_DIR: dir, AUTH_SECRET: "ignored" };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(() => portalSecret("portal_auth", env)).toThrow(join(dir, "portal_auth"));
    expect(portalSecret("portal_support", env)).toBeUndefined();
    expect(portalSecret("portal_support", env)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    writeFileSync(join(dir, "portal_auth"), "fixture-signing-key\n");
    expect(portalSecret("portal_auth", env)).toBe("fixture-signing-key");
  } finally {
    warn.mockRestore();
    rmSync(dir, { recursive: true });
  }
});
