// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
const state = vi.hoisted(() => ({ calls: 0, readOnly: false }));
vi.mock("@/auth", () => ({ auth: (handler: (request: NextRequest & { auth: null }) => Promise<Response>) => async (request: NextRequest) => {
  state.calls++;
  if (state.readOnly) (await import("@/lib/session-cookie-policy")).markSessionCookieReadOnly();
  const response = await handler(Object.assign(request, { auth: null }));
  response.headers.append("set-cookie", "__Secure-authjs.session-token=renewed; Path=/; Secure; HttpOnly");
  return response;
} }));
import { POST, OPTIONS } from "./route";
let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "portal-identity-route-"));
  const path = join(directory, "key"), keys = generateKeyPairSync("ed25519");
  writeFileSync(path, keys.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  vi.stubEnv("EXPERIMENT_IDENTITY_ENABLED", "1"); vi.stubEnv("EXPERIMENT_IDENTITY_KEY_FILE", path);
  vi.stubEnv("EXPERIMENT_HYPERMESH_ORIGIN", "https://hypermesh.example.test"); vi.stubEnv("EXPERIMENT_PORTAL_ORIGIN", "https://portal.example.test");
  vi.stubEnv("EXPERIMENT_HYPERMESH_TENANT", "12345678-1234-4234-8234-123456789abc");
  state.calls = 0; state.readOnly = false;
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(directory, { recursive: true, force: true }); });
const request = (origin = "https://hypermesh.example.test") => new NextRequest("https://portal.example.test/api/experiments/hypermesh-session", { method: "POST",
  headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ nonce: "12345678-1234-4234-8234-123456789abc" }) });
it("preserves successful Auth.js renewal cookies", async () => {
  const response = await POST(request()); expect(response.status).toBe(200);
  expect(response.headers.getSetCookie()).toHaveLength(1); expect(state.calls).toBe(1);
});
it("preserves the existing read-only session cookie policy", async () => {
  state.readOnly = true;
  const response = await POST(request()); expect(response.status).toBe(200);
  expect(response.headers.getSetCookie()).toEqual([]);
});
it("rejects disabled and foreign-origin requests before invoking authentication", async () => {
  expect((await POST(request("https://foreign.example.test"))).status).toBe(403); expect(state.calls).toBe(0);
  vi.stubEnv("EXPERIMENT_IDENTITY_ENABLED", "0");
  expect((await POST(request())).status).toBe(404); expect(state.calls).toBe(0);
  expect(OPTIONS(request()).status).toBe(404);
});
