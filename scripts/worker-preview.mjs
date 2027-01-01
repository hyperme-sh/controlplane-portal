// Disposable CI preview. Never follow a redirect to an identity provider.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { enrollment, matchesEnrollment, matchesLogout } from "./worker-redirects.mjs";
import { unstable_startWorker } from "wrangler";

const issuer = "https://issuer.example.invalid/realms/controlplane";
const origin = "https://portal.example.invalid";
const vars = {
  PORTAL_RUNTIME: "worker",
  AUTH_URL: origin,
  AUTH_TRUST_HOST: "true",
  NEXT_PUBLIC_CPEDGE_URL: "https://edge.example.invalid",
  AUTH_KEYCLOAK_ID: "controlplane-frontend",
  AUTH_KEYCLOAK_ISSUER: issuer,
};

const start = performance.now();
const worker = await unstable_startWorker({
  config: "wrangler.jsonc",
  bindings: {
    ...Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, { type: "plain_text", value }])),
    portal_auth: { type: "secret_text", value: randomBytes(32).toString("hex") },
  },
  dev: { remote: false, persist: false, watch: false },
});
try {
  await worker.ready;
  console.log("Local preview ready after %d ms", Math.round(performance.now() - start));
  const request = path => worker.fetch(origin + path, { redirect: "manual" });
  const health = await request("/api/health");
  assert.equal(health.status, 200);
  const body = await health.json();
  assert.equal(body.status, "ok");
  if (process.env.GITHUB_SHA) assert.equal(body.revision, process.env.GITHUB_SHA);
  const logout = await request("/signout/keycloak");
  assert.ok([302, 303, 307].includes(logout.status));
  assert.ok(matchesLogout(new URL(logout.headers.get("location")), origin, issuer), "Unexpected logout redirect");
  const signedOut = await request("/signed-out");
  assert.equal(signedOut.status, 200);
  const page = await signedOut.text();
  assert.ok(page.includes('href="/login"'), "Missing sign-in link");
  assert.ok(page.includes(vars.NEXT_PUBLIC_CPEDGE_URL), "Missing runtime public URL");
  for (const path of ["/login", "/signup"]) {
    const response = await request(path);
    assert.ok([302, 303, 307].includes(response.status), path);
    const location = new URL(response.headers.get("location"));
    assert.equal(location.origin + location.pathname, issuer + "/protocol/openid-connect/auth");
    assert.equal(location.searchParams.get("client_id"), vars.AUTH_KEYCLOAK_ID);
    assert.equal(location.searchParams.get("redirect_uri"), origin + "/api/auth/callback/keycloak");
  }
  for (const path of enrollment) {
    const response = await request(path);
    assert.ok([302, 303, 307].includes(response.status), path);
    const location = response.headers.get("location");
    assert.ok(location && URL.canParse(location, origin)
      && matchesEnrollment(path, new URL(location, origin), origin), path);
  }
  const dashboard = await request("/dashboard");
  assert.ok([302, 303, 307].includes(dashboard.status));
  assert.equal(new URL(dashboard.headers.get("location"), origin).pathname, "/login");
} finally {
  await worker.dispose();
}
