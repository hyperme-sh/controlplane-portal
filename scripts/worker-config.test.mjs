import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Worker build uses runtime bindings and leaves routing to infrastructure", () => {
  const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  assert.equal(config.name, "hypermesh-portal");
  assert.equal(config.main, ".open-next/worker.js");
  assert.deepEqual(config.assets, { directory: ".open-next/assets", binding: "ASSETS" });
  assert.deepEqual(config.vars, { PORTAL_RUNTIME: "worker" });
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  for (const key of ["routes", "route", "account_id"]) assert.ok(!(key in config));
  for (const flag of ["nodejs_compat", "global_fetch_strictly_public"]) {
    assert.ok(config.compatibility_flags.includes(flag));
  }
});

import { parse } from "yaml";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const workflow = parse(readFileSync(".github/workflows/deploy-production-workers.yml", "utf8"));

test("only a main dispatch packages a reachable semver tag and deploys its artifact", () => {
  const { build, package: pack, deploy } = workflow.jobs;
  assert.deepEqual(Object.keys(workflow.on).sort(), ["pull_request", "workflow_dispatch"]);
  assert.equal(workflow.on.workflow_dispatch.inputs.version.required, true);
  assert.equal(build.if, "github.event_name == 'pull_request'");
  for (const job of [pack, deploy]) {
    assert.equal(job.if, "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'");
    assert.equal(job["runs-on"], "ubuntu-latest");
  }
  for (const job of [build, pack]) {
    assert.ok(!job.environment);
    assert.doesNotMatch(JSON.stringify(job), /secrets\.|vars\.PORTAL_WORKER_VARS/);
    const commands = job.steps.map(step => step.run).join("\n");
    assert.match(commands, /GITHUB_SHA="\$\(git rev-parse HEAD\)" npm run build:worker/);
    assert.match(commands, /publish-worker.sh "\$stage" --dry-run/);
  }
  const tag = pack.steps.find(step => step.id === "tag").run;
  assert.ok(tag.includes(String.raw`^v[0-9]+\.[0-9]+\.[0-9]+$`));
  assert.ok(tag.includes('git merge-base --is-ancestor "$revision" "$GITHUB_SHA"'));
  assert.ok(tag.includes('git checkout --detach "$revision"'));
  assert.equal(pack.steps.at(-1).with.path, "bundle/");
  assert.equal(deploy.environment, "workers-production");
  assert.equal(deploy.needs, "package");
  assert.equal(deploy.steps[0].with.ref, "${{ github.sha }}");
  assert.match(deploy.steps[2].run, /npm ci --ignore-scripts/);
  assert.equal(deploy.steps[3].with["artifact-ids"], "${{ needs.package.outputs.artifact }}");
  assert.equal(deploy.steps[4].env.PORTAL_AUTH, "${{ secrets.PORTAL_AUTH }}");
  assert.match(deploy.steps.at(-1).run, /\.revision == env.APP_REVISION/);
});

test("publish keeps the private binding outside the staged artifact and removes it", () => {
  const root = mkdtempSync(join(tmpdir(), "portal-worker-"));
  try {
    const stage = join(root, "stage");
    mkdirSync(stage);
    mkdirSync(join(root, "node_modules/.bin"), { recursive: true });
    copyFileSync("wrangler.jsonc", join(root, "wrangler.jsonc"));
    writeFileSync(join(root, "node_modules/.bin/wrangler"), `#!/bin/bash
set -eu
[[ "$1" == deploy && "$2" == .open-next/worker.js && "$3" == --no-bundle ]]
[[ "$6" == --secrets-file && "$7" != "$PWD/"* && -z "\${PORTAL_AUTH:-}" ]]
jq -e '.portal_auth == "fixture-only"' "$7" >/dev/null
echo "$7"
`, { mode: 0o700 });
    const output = execFileSync("bash", [resolve("scripts/publish-worker.sh"), stage], {
      cwd: root, encoding: "utf8",
      env: { PATH: process.env.PATH, RUNNER_TEMP: root, PORTAL_AUTH: "fixture-only",
        PORTAL_WORKER_VARS: JSON.stringify({ AUTH_URL: "https://portal.example.invalid" }) },
    });
    assert.doesNotMatch(output, /fixture-only/);
    assert.throws(() => readFileSync(output.trim()), { code: "ENOENT" });
    const config = JSON.parse(readFileSync(join(stage, "wrangler.jsonc"), "utf8"));
    assert.deepEqual(config.vars, { AUTH_URL: "https://portal.example.invalid", PORTAL_RUNTIME: "worker" });
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("publish names missing or invalid PORTAL_WORKER_VARS without printing the input", () => {
  const root = mkdtempSync(join(tmpdir(), "portal-vars-"));
  try {
    const stage = join(root, "stage");
    mkdirSync(stage);
    copyFileSync("wrangler.jsonc", join(root, "wrangler.jsonc"));
    const invalid = [undefined, "", "fixture-only{", "null", "[]", '"fixture-only"',
      "{}", '{"AUTH_URL":42}', '{"AUTH_URL":"  "}'];
    for (const value of invalid) {
      const env = { PATH: process.env.PATH, RUNNER_TEMP: root };
      if (value !== undefined) env.PORTAL_WORKER_VARS = value;
      const result = spawnSync("bash", [resolve("scripts/publish-worker.sh"), stage, "--dry-run"],
        { cwd: root, encoding: "utf8", env });
      assert.ok(result.status > 0);
      assert.match(result.stderr, /PORTAL_WORKER_VARS/);
      assert.doesNotMatch(result.stdout + result.stderr, /fixture-only/);
    }
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

import { checkRedirects, matchesEnrollment, matchesSignIn, providerRoutes } from "./worker-redirects.mjs";

test("live redirects run after the serving revision check without deployment bindings", () => {
  const job = workflow.jobs["sign-in"];
  assert.equal(job.needs, "deploy");
  assert.equal(job.environment, undefined);
  assert.doesNotMatch(JSON.stringify(job), /secrets\./);
  assert.equal(job.steps.at(-1).run, "node scripts/worker-redirects.mjs");
});

const portal = "https://portal.hyperme.sh";
const authorize = "https://auth.hyperme.sh/realms/controlplane/protocol/openid-connect/auth"
  + "?client_id=controlplane-frontend&redirect_uri=" + encodeURIComponent(portal + "/api/auth/callback/keycloak");
const dashboard = "/dashboard/hypermesh";
const renter = dashboard + "/enroll?as=renter";
const host = dashboard + "/enroll?as=host";
const login = "/login?callbackUrl=" + encodeURIComponent(
  "/dashboard/hypermesh/enroll?as=renter&next=" + encodeURIComponent(dashboard),
);
const redirect = location => new Response(null, { status: 307, headers: { location } });

const signup = provider => portal + "/signup?provider=" + provider + "&callbackUrl=%2Fdashboard%2Fregister";
const logout = "https://auth.hyperme.sh/realms/controlplane/protocol/openid-connect/logout"
  + "?client_id=controlplane-frontend&post_logout_redirect_uri=" + encodeURIComponent(portal + "/signed-out");
function expectedRedirect(url) {
  if (url === portal + "/signout/keycloak") return redirect(logout);
  if (url === portal + "/signed-out") return new Response('<a href="/login">Sign in</a>');
  if (url.endsWith("/dashboard")) return redirect(dashboard);
  if (url.endsWith(dashboard)) return redirect(login);
  if (url === portal + renter || url === portal + host) {
    return redirect("/login?callbackUrl=" + encodeURIComponent(url.slice(portal.length)));
  }
  const provider = new URL(url).searchParams.get("provider");
  if (!provider) return redirect(authorize);
  const hint = provider === "microsoft" ? "microsoft-hyperme" : provider;
  return redirect(authorize + "&kc_idp_hint=" + hint);
}

test("preview signup keeps the non-production Microsoft alias and rejects unexpected hints", () => {
  const preview = "https://portal.example.invalid";
  const realm = "https://issuer.example.invalid/realms/controlplane";
  const target = new URL(realm + "/protocol/openid-connect/auth");
  target.searchParams.set("client_id", "controlplane-frontend");
  target.searchParams.set("redirect_uri", preview + "/api/auth/callback/keycloak");
  assert.ok(matchesSignIn(target, preview, realm));
  assert.deepEqual(providerRoutes("microsoft").map(([, hint]) => hint), ["microsoft", "github", "google"]);
  target.searchParams.set("kc_idp_hint", "microsoft");
  assert.ok(matchesSignIn(target, preview, realm, "microsoft"));
  assert.equal(matchesSignIn(target, preview, realm), false);
  target.searchParams.set("kc_idp_hint", "microsoft-hyperme");
  assert.equal(matchesSignIn(target, preview, realm, "microsoft"), false);
});

test("signed-out checks stop at the first redirect on each Portal route", async () => {
  const urls = [];
  await checkRedirects(async (url, options) => {
    urls.push(url);
    assert.equal(options.redirect, "manual");
    assert.ok(options.signal instanceof AbortSignal);
    return expectedRedirect(url);
  });
  assert.deepEqual(urls, [portal + "/login", portal + "/signup", portal + "/dashboard", portal + dashboard,
    portal + "/signout/keycloak", portal + "/signed-out", portal + renter, portal + host, signup("microsoft"), signup("github"), signup("google")]);
});

test("wrong destinations and request failures report only the affected path", async () => {
  for (const bad of [
    authorize.replace("auth.hyperme", "auth.test.hyperme"),
    authorize.replace("portal.hyperme", "portal.test.hyperme"),
    authorize.replace("controlplane-frontend", "other"),
    authorize + "&client_id=other", "https://[invalid",
  ]) {
    await assert.rejects(checkRedirects(async url => {
      return url.endsWith("/signup") ? redirect(bad + "&state=private") : expectedRedirect(url);
    }), { message: "Unexpected Portal redirect or request failure on /signup" });
  }
  await assert.rejects(checkRedirects(async url => {
    if (url.endsWith("/login")) throw new Error("private");
    if (url.endsWith("/signup")) return new Response("unexpected");
    if (!url.endsWith("/dashboard") && !url.endsWith(dashboard)) return expectedRedirect(url);
    return redirect("https://other.invalid" + login);
  }), { message: "Unexpected Portal redirect or request failure on /login, /signup, /dashboard, /dashboard/hypermesh" });
});

test("the production dashboard alias precedes the renter enrollment guard", async () => {
  await assert.rejects(checkRedirects(async url => {
    if (url.endsWith("/dashboard")) return redirect(login);
    if (url.endsWith(dashboard)) return redirect("/login?callbackUrl=%2Fdashboard");
    return expectedRedirect(url);
  }), { message: "Unexpected Portal redirect or request failure on /dashboard, /dashboard/hypermesh" });
});

test("provider redirects require one matching hint and generic entry points stay unhinted", async () => {
  for (const [url, query] of [
    [signup("microsoft"), "&kc_idp_hint=microsoft"],
    [signup("github"), "&kc_idp_hint=google"],
    [signup("google"), ""],
    [signup("google"), "&kc_idp_hint=google&kc_idp_hint=github"],
    [portal + "/login", "&kc_idp_hint=microsoft-hyperme"],
    [portal + "/signup", "&kc_idp_hint="],
  ]) {
    await assert.rejects(checkRedirects(async requested => requested === url
      ? redirect(authorize + query + "&state=private") : expectedRedirect(requested)),
    { message: "Unexpected Portal redirect or request failure on " + url.slice(portal.length) });
  }
});

test("preview enrollment callbacks stay on the disposable Worker", () => {
  const preview = "https://portal.example.invalid";
  for (const path of [host, renter]) {
    const loginPath = "/login?callbackUrl=" + encodeURIComponent(path);
    assert.ok(matchesEnrollment(path, new URL(loginPath, preview), preview));
    assert.equal(matchesEnrollment(path, new URL(loginPath, portal), preview), false);
  }
});

test("direct enrollment keeps exactly one callback with the requested role", async () => {
  for (const [path, wrong] of [[host, renter], [renter, host]]) {
    for (const query of [
      "callbackUrl=" + encodeURIComponent(wrong),
      "callbackUrl=" + encodeURIComponent(dashboard + "/enroll"),
      "callbackUrl=" + encodeURIComponent(path) + "&callbackUrl=" + encodeURIComponent(wrong),
    ]) {
      await assert.rejects(checkRedirects(async url => url === portal + path
        ? redirect("/login?" + query + "&state=private") : expectedRedirect(url)),
      { message: "Unexpected Portal redirect or request failure on " + path });
    }
  }
});

test("signed-out logout uses only the production client and return URL", async () => {
  for (const bad of [
    logout.replace("auth.hyperme", "auth.test.hyperme"),
    logout.replace("controlplane-frontend", "other"),
    logout.replace("signed-out", "dashboard"),
    logout + "&post_logout_redirect_uri=private",
    logout + "&id_token_hint=private",
  ]) {
    await assert.rejects(checkRedirects(async url => url.endsWith("/signout/keycloak")
      ? redirect(bad) : expectedRedirect(url)),
    { message: "Unexpected Portal redirect or request failure on /signout/keycloak" });
  }
});

test("logout return page offers sign-in without redirecting", async () => {
  for (const bad of [redirect("/login"), new Response("private"), new Response("unavailable", { status: 503 })]) {
    await assert.rejects(checkRedirects(async url => url.endsWith("/signed-out") ? bad : expectedRedirect(url)),
      { message: "Unexpected Portal redirect or request failure on /signed-out" });
  }
});

test("Worker preview builds its first parent separately with the parent revision", () => {
  const build = parse(readFileSync(".github/workflows/worker-build.yml", "utf8"));
  const steps = build.jobs.worker.steps;
  const checkout = steps.find(step => step.uses?.startsWith("actions/checkout@"));
  assert.equal(checkout.with["fetch-depth"], 2);
  assert.equal(checkout.with["persist-credentials"], false);
  const preview = steps.find(step => step.run?.includes("node scripts/worker-preview.mjs"));
  assert.ok(preview.run.includes("git rev-parse HEAD^1"));
  assert.ok(preview.run.includes('git archive "$parent" | tar -x -C "$previous"'));
  assert.ok(preview.run.includes('GITHUB_SHA="$parent" npm run build:worker'));
  assert.ok(preview.run.includes('node scripts/worker-preview.mjs "$previous" "$parent"'));
});
