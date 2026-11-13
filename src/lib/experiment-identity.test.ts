// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { chmodSync, linkSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jwtVerify } from "jose";
import { experimentIdentitySettings, identityPreflight, issueExperimentIdentity, readExperimentIdentityKey } from "./experiment-identity";
const keys = generateKeyPairSync("ed25519");
const settings = { origin: "https://hypermesh.example.test", issuer: "https://portal.example.test", tenant: "12345678-1234-4234-8234-123456789abc", keyFile: "/private/key" };
const nonce = "12345678-1234-4234-8234-123456789abc";
const request = (body: unknown = { nonce }, headers: Record<string, string> = {}) => new Request(settings.issuer + "/api/experiments/hypermesh-session", {
  method: "POST", headers: { origin: settings.origin, "content-type": "application/json", ...headers }, body: JSON.stringify(body),
});
const native = () => ({ accountSubject: "verified-account", accessToken: "server-native-token", accessTokenExpiresAt: Date.now() + 120_000, expires: new Date(Date.now() + 3600_000).toISOString() });
afterEach(() => vi.useRealTimers());

describe("product identity assertion", () => {
  it("signs only the authenticated account with a fixed tenant, audience, nonce and short validity", async () => {
    const response = await issueExperimentIdentity(request(), native(), settings, () => keys.privateKey);
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(settings.origin);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json();
    const { payload } = await jwtVerify(body.assertion, keys.publicKey, { algorithms: ["EdDSA"], typ: "hypermesh-experiment-identity-v1", issuer: settings.issuer, audience: settings.origin });
    expect(payload).toMatchObject({ tenant: settings.tenant, nonce, subject: "verified-account" });
    expect(payload.exp! - payload.iat!).toBe(60);
    expect(Object.keys(payload).sort()).toEqual(["aud", "exp", "iat", "iss", "nonce", "subject", "tenant"]);
    expect(JSON.stringify(body)).not.toContain("server-native-token");
  });
  it("distinguishes confirmed anonymous sessions from failed or expired authentication", async () => {
    const anonymous = await issueExperimentIdentity(request(), null, settings, () => keys.privateKey);
    expect(anonymous.status).toBe(200);
    const { payload } = await jwtVerify((await anonymous.json()).assertion, keys.publicKey);
    expect(payload.subject).toBeNull();
    expect((await issueExperimentIdentity(request({ nonce }, { cookie: "__Secure-authjs.session-token.0=invalid" }), null, settings, () => keys.privateKey)).status).toBe(401);
    for (const session of [{ ...native(), authError: "RefreshUnavailable" }, { ...native(), accountSubject: undefined }, { ...native(), accessToken: undefined },
      { ...native(), accountSubject: "apikey:caller" }, { ...native(), accessTokenExpiresAt: Date.now() + 1000 }, { ...native(), expires: "invalid" }]) {
      expect((await issueExperimentIdentity(request(), session, settings, () => keys.privateKey)).status).toBe(503);
    }
  });
  it("rechecks native expiry after body and key loading delays", async () => {
    vi.useFakeTimers(); vi.setSystemTime(1_000_000);
    const session = native();
    const response = await issueExperimentIdentity(request(), session, settings, () => { vi.setSystemTime(1_200_000); return keys.privateKey; });
    expect(response.status).toBe(503);
  });
  it("rejects foreign origins, client identity fields and oversized bodies without signing", async () => {
    const load = vi.fn(() => keys.privateKey);
    expect((await issueExperimentIdentity(request({ nonce }, { origin: "https://foreign.example.test" }), native(), settings, load)).status).toBe(403);
    for (const body of [{ nonce, subject: "forged" }, { nonce, tenant: settings.tenant }, { nonce: "x".repeat(300) }, { nonce: "invalid" }]) {
      expect((await issueExperimentIdentity(request(body), native(), settings, load)).status).toBe(400);
    }
    expect(load).not.toHaveBeenCalled();
  });
});

it("preflight grants credentials only to the configured origin and JSON POST", () => {
  const preflight = (changes: Record<string, string> = {}) => new Request(settings.issuer + "/api/experiments/hypermesh-session", { method: "OPTIONS", headers: {
    origin: settings.origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type", ...changes,
  } });
  expect(identityPreflight(preflight(), settings).status).toBe(204);
  expect(identityPreflight(preflight({ origin: "https://foreign.example.test" }), settings).status).toBe(403);
  expect(identityPreflight(preflight({ "access-control-request-headers": "content-type,x-user-id" }), settings).status).toBe(403);
  expect(identityPreflight(preflight({ "access-control-request-method": "GET" }), settings).status).toBe(403);
});

it("configuration defaults off and rejects unbounded origins and tenant bindings", () => {
  expect(experimentIdentitySettings({})).toBeNull();
  const env = { EXPERIMENT_IDENTITY_ENABLED: "1", EXPERIMENT_HYPERMESH_ORIGIN: settings.origin, EXPERIMENT_PORTAL_ORIGIN: settings.issuer,
    EXPERIMENT_HYPERMESH_TENANT: settings.tenant, EXPERIMENT_IDENTITY_KEY_FILE: settings.keyFile };
  expect(experimentIdentitySettings(env)).toEqual(settings);
  for (const change of [{ EXPERIMENT_HYPERMESH_ORIGIN: "http://insecure" }, { EXPERIMENT_PORTAL_ORIGIN: settings.origin },
    { EXPERIMENT_HYPERMESH_TENANT: "00000000-0000-0000-0000-000000000000" }, { EXPERIMENT_IDENTITY_KEY_FILE: "relative" }]) {
    expect(() => experimentIdentitySettings({ ...env, ...change })).toThrow();
  }
});

it("signing keys must be private owned regular files, not links or public-readable material", () => {
  const directory = mkdtempSync(join(tmpdir(), "portal-experiment-key-")), path = join(directory, "key");
  try {
    writeFileSync(path, keys.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
    expect(readExperimentIdentityKey(path).asymmetricKeyType).toBe("ed25519");
    chmodSync(path, 0o644); expect(() => readExperimentIdentityKey(path)).toThrow(); chmodSync(path, 0o600);
    symlinkSync(path, join(directory, "link")); expect(() => readExperimentIdentityKey(join(directory, "link"))).toThrow();
    linkSync(path, join(directory, "hard")); expect(() => readExperimentIdentityKey(path)).toThrow();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
