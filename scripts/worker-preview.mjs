// Disposable CI preview. Never follow a redirect to an identity provider.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { unstable_startWorker } from "wrangler";

const issuer = "https://issuer.example.invalid/realms/controlplane";
const origin = "https://portal.example.invalid";
const vars = {
  PORTAL_RUNTIME: "worker",
  AUTH_URL: origin,
  AUTH_TRUST_HOST: "true",
  AUTH_KEYCLOAK_ID: "controlplane-frontend",
  AUTH_KEYCLOAK_ISSUER: issuer,
  portal_auth: randomBytes(32).toString("hex"),
};

const start = performance.now();
const worker = await unstable_startWorker({
  config: "wrangler.jsonc",
  bindings: Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, { type: "plain_text", value }])),
  dev: { remote: false },
});
try {
  await worker.ready;
  console.log("Local preview ready after %d ms", Math.round(performance.now() - start));
  const request = path => worker.fetch(new Request(origin + path, { redirect: "manual" }));
  const health = await request("/api/health");
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, "ok");
  for (const path of ["/login", "/signup"]) {
    const response = await request(path);
    assert.ok([302, 303, 307].includes(response.status), path);
    const location = new URL(response.headers.get("location"));
    assert.equal(location.origin + location.pathname, issuer + "/protocol/openid-connect/auth");
    assert.equal(location.searchParams.get("client_id"), vars.AUTH_KEYCLOAK_ID);
    assert.equal(location.searchParams.get("redirect_uri"), origin + "/api/auth/callback/keycloak");
  }
  const dashboard = await request("/dashboard");
  assert.ok([302, 303, 307].includes(dashboard.status));
  assert.equal(new URL(dashboard.headers.get("location"), origin).pathname, "/login");
} finally {
  await worker.dispose();
}
