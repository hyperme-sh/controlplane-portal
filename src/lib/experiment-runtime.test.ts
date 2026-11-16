// @vitest-environment node
import { test } from "vitest";
import assert from "node:assert/strict";
import { createExperimentRuntime, type ExperimentEvent, type ExperimentSink } from "./experiment-runtime";
const tenant = "12345678-1234-4234-8234-123456789abc";
const secret = new Uint8Array(32).fill(41);
const action = "12345678-1234-4234-8234-123456789abc";
const definitions = [{ key: "signup", control: "control", variants: ["control", "treatment"], metrics: ["signup"] }];
const privacy = () => ({ consent: true, retentionUntil: 1_000_000, deletionRequested: false });
const header = (rows: readonly string[]) => rows.map(row => row.split(";")[0]).join("; ");
function fixture(sinks?: ExperimentSink[], scope = tenant) {
  const saved = new Map<string, string>(); const sent: ExperimentEvent[] = [];
  const p = { healthy: true, async refresh() { return true; }, guardrailHealthy() { return this.healthy; }, async choose() { return "treatment"; } };
  const open = createExperimentRuntime({ tenant: scope, secret, provider: p, experiments: definitions, clock: () => 100,
    outbox: { async retain(e) { const serialized = JSON.stringify(e); if (saved.has(e.event_id) && saved.get(e.event_id) !== serialized) throw Error("Conflict"); saved.set(e.event_id, serialized); } },
    sinks: sinks ?? [{ supportedEventTypes: ["experiment.exposure.v1", "experiment.conversion.v2"], async send(e) { sent.push(e); } }] });
  return { open, saved, sent, p };
}

test("compiled control, consent revocation and in-flight disable override retained cohorts", async () => {
  const f = fixture(); let allowed = true;
  const request = await f.open({ cookies: "", verifiedPrincipal: null, privacy: () => allowed ? privacy() : null });
  assert.equal((await request.evaluate("signup")).variant, "treatment");
  f.p.healthy = false;
  assert.equal((await request.evaluate("signup")).variant, "control");
  assert.equal(await request.record("signup", action), false);
  f.p.healthy = true; allowed = false;
  assert.equal((await request.evaluate("signup")).variant, "control");
  assert.deepEqual(await request.cookies(), []);
  assert.equal(await request.record("signup", action), false);
  assert.equal(f.saved.size, 0);
});

test("server identity preserves original assignment, and tenant boundaries reject old cookies", async () => {
  const f = fixture(); const a = await f.open({ cookies: "", verifiedPrincipal: null, privacy });
  const first = await a.evaluate("signup"); const cookies = header(await a.cookies());
  const b = await f.open({ cookies, verifiedPrincipal: "account-one", privacy });
  assert.deepEqual(await b.evaluate("signup"), first);
  const foreign = await fixture(undefined, "22345678-1234-4234-8234-123456789abc").open({ cookies, verifiedPrincipal: null, privacy });
  assert.notEqual((await foreign.evaluate("signup")).assignment_hash, first.assignment_hash);
});

test("dual sinks receive one stable event ID and identical identity-free payloads", async () => {
  const deliveries: ExperimentEvent[] = [];
  const sink: ExperimentSink = { supportedEventTypes: ["experiment.conversion.v2"], async send(e) { deliveries.push(e); } };
  const f = fixture([sink, sink]);
  const request = await f.open({ cookies: "", verifiedPrincipal: "private-account", privacy });
  await request.evaluate("signup");
  assert.equal(await request.record("signup", action, "signup"), true);
  assert.equal(deliveries.length, 2); assert.equal(deliveries[0], deliveries[1]);
  assert.equal(deliveries[0].event_id, action);
  assert.equal(deliveries[0].event_type, "experiment.conversion.v2");
  assert.equal(JSON.stringify(deliveries).includes("private-account"), false);
  assert.equal(f.saved.size, 1);
  assert.equal(await request.record("signup", action, "unknown"), false);
});

test("unsupported named conversions never fall back to legacy conversion", async () => {
  const f = fixture([{ supportedEventTypes: ["experiment.conversion.v1"], async send() { assert.fail(); } }]);
  const request = await f.open({ cookies: "", verifiedPrincipal: null, privacy });
  assert.equal(await request.record("signup", action, "signup"), false);
  assert.equal(f.saved.size, 0);
});

test("expired, deleted or unavailable privacy forbids storage and both sinks", async () => {
  for (const policy of [null, { ...privacy(), retentionUntil: 100_000 }, { ...privacy(), deletionRequested: true }]) {
    const f = fixture(); const request = await f.open({ cookies: "", verifiedPrincipal: null, privacy: () => policy });
    assert.equal(await request.record("signup", action), false); assert.equal(f.saved.size, 0); assert.equal(f.sent.length, 0);
  }
});


test("recording cannot replace a displayed fallback with a successful later choice", async () => {
  const f = fixture(); let choices = 0;
  f.p.choose = async () => { if (++choices === 1) throw Error("refresh changed"); return "treatment"; };
  const request = await f.open({ cookies: "", verifiedPrincipal: null, privacy });
  assert.equal((await request.evaluate("signup")).variant, "control");
  assert.equal(await request.record("signup", action), false);
  assert.equal(choices, 1); assert.equal(f.saved.size, 0); assert.equal(f.sent.length, 0);
});


test("measurement scope exists only after native assignment and current consent checks", async () => {
  const seen: unknown[] = []; let consent = true, inside = false;
  const open = createExperimentRuntime({ tenant, secret, experiments: definitions, clock: () => 100,
    provider: { async refresh() { return true; }, guardrailHealthy() { return true; }, async choose() { return "treatment"; } },
    outbox: { async retain() { assert.equal(inside, true); } },
    sinks: [{ supportedEventTypes: ["experiment.exposure.v1"], async send() { assert.equal(inside, true); } }],
    async measure(scope, work) {
      assert.equal(scope.current(), true);
      seen.push(Object.keys(scope).sort()); seen.push([scope.experiment, scope.variant]);
      inside = true; try { return await work(); } finally { inside = false; }
    },
  });
  const request = await open({ cookies: "", verifiedPrincipal: "private-user", privacy: () => consent ? privacy() : null });
  assert.equal(await request.record("signup", action), false);
  await request.evaluate("signup");
  assert.deepEqual(seen, []);
  assert.equal(await request.record("signup", "browser-invalid"), false);
  assert.deepEqual(seen, []);
  assert.equal(await request.record("signup", action), true);
  assert.deepEqual(seen, [["current", "experiment", "variant"], ["signup", "treatment"]]);
  consent = false;
  assert.equal(await request.record("signup", action), false);
  assert.equal(seen.length, 2);
});
