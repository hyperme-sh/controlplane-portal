// Disposable CI preview. Never follow a redirect to an identity provider.
import assert from "node:assert/strict";
import { encode } from "next-auth/jwt";
import { randomBytes } from "node:crypto";
import { enrollment, matchesEnrollment, matchesLogout, matchesSignIn, providerRoutes, signIn } from "./worker-redirects.mjs";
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

// Both previews use the same disposable binding. No deployed credentials or browser data.
const secret = randomBytes(32).toString("hex");
const startPreview = () => unstable_startWorker({
  config: "wrangler.jsonc",
  bindings: {
    ...Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, { type: "plain_text", value }])),
    portal_auth: { type: "secret_text", value: secret },
  },
  dev: { remote: false, persist: false, watch: false },
});
const subject = "preview-account";
const claims = Buffer.from(JSON.stringify({ sub: subject })).toString("base64url");
const accessToken = `fixture.${claims}.fixture`;
const salt = "__Secure-authjs.session-token";
const fixture = await encode({
  secret, salt,
  token: {
    sub: subject, accountSubject: subject, accessToken,
    accessTokenExpiresAt: Date.now() + 600_000,
    keycloakIdToken: "fixture-id", refreshToken: "fixture-refresh",
  },
});

async function checkReturningAccount(preview) {
  const response = await preview.fetch(origin + "/api/auth/session", {
    redirect: "manual", headers: { cookie: `${salt}=${fixture}` },
  });
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.ok(session?.accountSubject === subject, "Missing preview account");
  assert.ok(session.accessToken === accessToken && !session.authError, "Expected a valid preview session");
  assert.ok(!("refreshToken" in session) && !("keycloakIdToken" in session), "Unexpected private session fields");
}

const start = performance.now();
const worker = await startPreview();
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
  for (const [path, hint] of [...signIn, ...providerRoutes("microsoft")]) {
    const response = await request(path);
    assert.ok([302, 303, 307].includes(response.status), path);
    const location = response.headers.get("location");
    assert.ok(location && URL.canParse(location)
      && matchesSignIn(new URL(location), origin, issuer, hint), path);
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
  await checkReturningAccount(worker);
} finally {
  await worker.dispose();
}

const restarted = await startPreview();
try {
  await restarted.ready;
  await checkReturningAccount(restarted);
  console.log("Returning account verified across disposable Worker restart");
} finally {
  await restarted.dispose();
}
