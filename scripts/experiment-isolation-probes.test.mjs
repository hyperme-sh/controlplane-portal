import test from "node:test";
import assert from "node:assert/strict";
import { checkExperimentIsolation } from "./experiment-isolation-probes.mjs";
function participants(overrides = {}) {
  return ["a", "b"].map((id, index) => {
    const tenant = `${index+1}2345678-1234-4234-8234-123456789abc`;
    const shown = { tenant, cohort: id.repeat(64), display: id, variant: "welcome", consented: true };
    return { tenant, shown, post: async body => body.action === "exposure" ? { status: 400, body: { error: "Displayed assignment required" } } :
      body.tenant !== tenant ? { status: 403, body: { error: "Tenant selection refused" } } : { status: 200, body: shown }, ...overrides };
  });
}
test("both native scopes reject foreign displays/selections and preserve own assignment", async () => {
  const [a, b] = participants(), cases = [];
  await checkExperimentIsolation(a, b, name => cases.push(name));
  assert.deepEqual(cases, ["cross-tenant-displays-refused", "cross-tenant-selection-refused", "tenant-scopes-preserved-after-refusal"]);
});
for (const status of [200, 401, 404, 429, 503]) test(`unexpected ${status} cannot pass as tenant refusal`, async () => {
  const [a, b] = participants({ post: async () => ({ status, body: { error: "Displayed assignment required" } }) });
  await assert.rejects(checkExperimentIsolation(a, b, () => assert.fail()));
});
test("scope selection rejects outages rather than treating them as authorization denial", async () => {
  const [a, b] = participants(); const original = b.post;
  b.post = async body => body.action === "evaluate" && body.tenant !== b.tenant ? { status: 503, body: { error: "Tenant selection refused" } } : original(body);
  const cases = []; await assert.rejects(checkExperimentIsolation(a, b, name => cases.push(name)));
  assert.deepEqual(cases, ["cross-tenant-displays-refused"]);
});
