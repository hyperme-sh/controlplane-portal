// Disposable CI preview. Never follow a redirect to an identity provider.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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
const startPreview = (config) => unstable_startWorker({
  config,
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
// Use the parent lockfile's Auth.js codec so a dependency change is exercised too.
const [previous, parent] = process.argv.slice(2);
assert.match(parent, /^[a-f0-9]{40}$/);
assert.match(process.env.GITHUB_SHA, /^[a-f0-9]{40}$/);
assert.notEqual(parent, process.env.GITHUB_SHA);
const previousRequire = createRequire(join(previous, "package.json"));
const { encode } = await import(pathToFileURL(previousRequire.resolve("next-auth/jwt")));
const fixture = await encode({
  secret, salt,
  token: {
    sub: subject, accountSubject: subject, accessToken,
    accessTokenExpiresAt: Date.now() + 600_000,
    keycloakIdToken: "fixture-id", refreshToken: "fixture-refresh",
  },
});

function returningRequest(preview, path) {
  return preview.fetch(origin + path, {
    redirect: "manual", headers: { cookie: `${salt}=${fixture}` },
  });
}

async function checkReturningAccount(preview) {
  const response = await returningRequest(preview, "/api/auth/session");
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.ok(session?.accountSubject === subject, "Missing preview account");
  assert.ok(session.accessToken === accessToken && !session.authError, "Expected a valid preview session");
  assert.ok(!("refreshToken" in session) && !("keycloakIdToken" in session), "Unexpected private session fields");
}

// Fixed signup destinations from hypermesh/lib/portal.ts. Request only known
// preview paths, never a URL supplied by a redirect response.
async function checkMarketingSignup(preview) {
  for (const target of [
    "/dashboard/hypermesh/enroll?as=renter",
    "/dashboard/hypermesh/enroll?as=host&next=%2Fdashboard%2Fhypermesh%2Fhost%2Fenroll",
    "/dashboard/hypermesh/enroll?as=renter&next=%2Fdashboard%2Fhypermesh%2Frenter%2Fcatalog",
  ]) {
    const signup = await returningRequest(preview, "/signup?callbackUrl=" + encodeURIComponent(target));
    await signup.body?.cancel();
    assert.ok([302, 303, 307].includes(signup.status), target);
    assert.ok(signup.headers.get("location") === origin + target, "Wrong signup destination for " + target);
    const page = await returningRequest(preview, target);
    assert.equal(page.status, 200, target);
    assert.ok((await page.text()).includes("Hypermesh enrollment"), "Missing enrollment page for " + target);
  }
}

async function checkRevision(preview, revision) {
  await preview.ready;
  const health = await preview.fetch(origin + "/api/health", { redirect: "manual" });
  assert.equal(health.status, 200);
  const body = await health.json();
  assert.equal(body.status, "ok");
  assert.equal(body.revision, revision);
}

const prior = await startPreview(join(previous, "wrangler.jsonc"));
try {
  await checkRevision(prior, parent);
  await checkReturningAccount(prior);
} finally {
  await prior.dispose();
}

const start = performance.now();
const worker = await startPreview("wrangler.jsonc");
try {
  await checkRevision(worker, process.env.GITHUB_SHA);
  console.log("Local preview ready after %d ms", Math.round(performance.now() - start));
  const request = path => worker.fetch(origin + path, { redirect: "manual" });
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
  await checkMarketingSignup(worker);
  console.log("Returning account verified across parent and current Worker builds");
} finally {
  await worker.dispose();
}
