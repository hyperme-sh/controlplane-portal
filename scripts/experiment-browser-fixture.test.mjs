import test from "node:test";
import assert from "node:assert/strict";
import { validateExperimentBrowserFixture, scheduledExperiments, completeExperimentLogin } from "./experiment-browser-fixture.mjs";
const fixture = { version: 2, site_origin: "https://portal.example.test", tenant: "12345678-1234-4234-8234-123456789abc", expected_subject: "native-account",
  login: { url: "https://portal.example.test/api/auth/signin/keycloak", origins: ["https://id.example.test"], credentials: { username: "tester", password: "private" },
    steps: [{ action: "fill", origin: "https://id.example.test", selector: "#username", credential: "username" }] } };
fixture.isolation = { tenant: "22345678-1234-4234-8234-123456789abc", expected_subject: "second-native-account", login: structuredClone(fixture.login) };
test("private form fixture has exact origins and no bearer/storage state injection", () => {
  assert.deepEqual(validateExperimentBrowserFixture(fixture), fixture);
  for (const value of [{ ...fixture, storageState: {} }, { ...fixture, site_origin: "http://insecure.test" },
    { ...fixture, login: { ...fixture.login, url: "https://foreign.test/login" } },
    { ...fixture, login: { ...fixture.login, credentials: { token: "bearer" } } },
    { ...fixture, login: { ...fixture.login, steps: [{ ...fixture.login.steps[0], origin: fixture.site_origin }] } }]) {
    assert.throws(() => validateExperimentBrowserFixture(value), /required/);
  }
});
test("owner browser entrypoint requires exact scheduled central context", () => {
  const env = { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "schedule", GITHUB_WORKFLOW_REF: "FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main",
    GITHUB_REPOSITORY: "hyperme-sh/controlplane-portal", GITHUB_REF: "refs/heads/main", NIGHTLY_SUITE: "flags-portal-browser" };
  assert.equal(scheduledExperiments(env), true);
  for (const key of Object.keys(env)) assert.equal(scheduledExperiments({ ...env, [key]: "foreign" }), false);
  assert.equal(scheduledExperiments({ ...env, GITHUB_EVENT_NAME: "workflow_dispatch" }), false);
});

test("two distinct declared tenants and native subjects are required before browser setup", () => {
  for (const value of [{ ...fixture, version: 1 }, { ...fixture, isolation: undefined },
    { ...fixture, isolation: { ...fixture.isolation, tenant: fixture.tenant } },
    { ...fixture, isolation: { ...fixture.isolation, expected_subject: fixture.expected_subject } },
    { ...fixture, isolation: { ...fixture.isolation, storageState: {} } }]) {
    assert.throws(() => validateExperimentBrowserFixture(value), /required/);
  }
});

test("primary-only v1 fixture remains executable while secondary provisioning is deferred", () => {
  const { isolation, ...primary } = fixture; primary.version = 1;
  assert.deepEqual(validateExperimentBrowserFixture(primary), primary);
  assert.equal(validateExperimentBrowserFixture(primary).isolation, undefined);
});


function nativeLoginPage(initial, destination = "https://portal.test.hyperme.sh/dashboard") {
  let url = initial;
  const clicks = [];
  return { clicks, url: () => url,
    async waitForURL(predicate, options) {
      assert.equal(options.timeout, 30000);
      if (!predicate(new URL(url))) throw Error("Native return unavailable");
    },
    getByRole(role, options) {
      assert.equal(role, "button"); assert.deepEqual(options, { name: "Accept", exact: true });
      return { async click() { clicks.push(url); url = destination; } };
    },
  };
}
const nativeFixture = { site_origin: "https://portal.test.hyperme.sh", login: { origins: ["https://auth.test.hyperme.sh"] } };
test("native TEST consent is accepted only when required, then Portal return is mandatory", async () => {
  const required = "https://auth.test.hyperme.sh/realms/controlplane/login-actions/required-action?execution=OAUTH_GRANT";
  const page = nativeLoginPage(required);
  await completeExperimentLogin(page, nativeFixture);
  assert.deepEqual(page.clicks, [required]);
  const returning = nativeLoginPage("https://portal.test.hyperme.sh/dashboard");
  await completeExperimentLogin(returning, nativeFixture);
  assert.deepEqual(returning.clicks, []);
  const subpage = nativeLoginPage("https://portal.test.hyperme.sh/dashboard/experiments");
  await completeExperimentLogin(subpage, nativeFixture);
  assert.deepEqual(subpage.clicks, []);
});
test("foreign provider, wrong realm, denied consent and failed login cannot pass", async () => {
  for (const url of ["https://auth.hyperme.sh/realms/controlplane/login-actions/required-action",
    "https://auth.test.hyperme.sh/realms/other/login-actions/required-action",
    "https://portal.test.hyperme.sh/dashboard-preview", "https://other.test/dashboard",
    "https://portal.test.hyperme.sh/api/auth/error", "https://auth.test.hyperme.sh/realms/controlplane/login-actions/authenticate"]) {
    const page = nativeLoginPage(url);
    await assert.rejects(() => completeExperimentLogin(page, nativeFixture));
    assert.deepEqual(page.clicks, []);
  }
  const consent = "https://auth.test.hyperme.sh/realms/controlplane/login-actions/required-action";
  const denied = nativeLoginPage(consent, "https://portal.test.hyperme.sh/api/auth/error");
  await assert.rejects(() => completeExperimentLogin(denied, nativeFixture));
  const undeclared = nativeLoginPage(consent);
  await assert.rejects(() => completeExperimentLogin(undeclared, { ...nativeFixture, login: { origins: ["https://other.test"] } }));
  assert.deepEqual(undeclared.clicks, []);
});
