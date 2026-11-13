import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function checkExperimentIsolation(a, b, passed) {
  assert.notEqual(a.tenant, b.tenant);
  for (const participant of [a, b]) {
    assert.equal(participant.shown.tenant, participant.tenant);
    assert.match(participant.shown.cohort, /^[a-f0-9]{64}$/);
    assert.equal(typeof participant.shown.display, "string");
  }
  assert.notEqual(a.shown.cohort, b.shown.cohort);
  for (const [owner, foreign] of [[a, b], [b, a]]) {
    const response = await owner.post({ action: "exposure", tenant: owner.tenant, display: foreign.shown.display, eventId: randomUUID() });
    assert.equal(response.status, 400);
    assert.equal(response.body.error, "Displayed assignment required");
  }
  passed("cross-tenant-displays-refused");
  for (const [owner, foreign] of [[a, b], [b, a]]) {
    const response = await owner.post({ action: "evaluate", tenant: foreign.tenant });
    assert.equal(response.status, 403);
    assert.equal(response.body.error, "Tenant selection refused");
  }
  passed("cross-tenant-selection-refused");
  for (const owner of [a, b]) {
    const response = await owner.post({ action: "evaluate", tenant: owner.tenant });
    assert.equal(response.status, 200); assert.equal(response.body.consented, true);
    assert.equal(response.body.tenant, owner.tenant); assert.equal(response.body.cohort, owner.shown.cohort);
    assert.equal(response.body.variant, owner.shown.variant);
  }
  passed("tenant-scopes-preserved-after-refusal");
}
