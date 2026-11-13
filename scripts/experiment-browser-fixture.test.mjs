import test from "node:test";
import assert from "node:assert/strict";
import { validateExperimentBrowserFixture, scheduledExperiments } from "./experiment-browser-fixture.mjs";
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
