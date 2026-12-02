import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import test from "node:test";
import { cleanupSuite, confirmCleanup, qualifyDisposableCleanup, verifiedSignup } from "./fresh-renter-cleanup.mjs";
import { issuer } from "./fresh-renter-contract.mjs";

const subject = "9dfc960d-d648-45c6-98e3-d9f0974bf101";
const sid = "Opaque_session-54SZ3cP8w";
const native = { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "schedule", GITHUB_RUN_ATTEMPT: "1",
  GITHUB_WORKFLOW_REF: "FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main",
  GITHUB_REPOSITORY: "hyperme-sh/controlplane-portal", GITHUB_REF: "refs/heads/main", GITHUB_RUN_ID: "127",
  NIGHTLY_SUITE: cleanupSuite, PORTAL_FRESH_RENTER_RECOVERY_SOCKET: "/private/owner.sock" };

test("only a fresh verified native Portal token can supply the handoff subject and session", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const started = Date.now() - 1_000;
  const now = Math.floor(Date.now() / 1_000);
  const claims = { iss: issuer, sub: subject, sid, iat: now, exp: now + 300, azp: "controlplane-frontend", typ: "Bearer" };
  const sign = (data, key = privateKey) => new SignJWT(data).setProtectedHeader({ alg: "RS256" }).sign(key);
  const session = { accountSubject: subject, accessToken: await sign(claims) };
  assert.deepEqual(await verifiedSignup(session, started, publicKey), { subject, session: sid, expires: (now + 300) * 1_000 });
  for (const changed of [{ iss: "https://auth.hyperme.sh/realms/controlplane" }, { azp: "other-client" },
    { typ: "ID" }, { sid: undefined }, { sid: "not/a/session" }, { iat: now - 120 }, { exp: now - 1 }]) {
    await assert.rejects(verifiedSignup({ ...session, accessToken: await sign({ ...claims, ...changed }) }, started, publicKey));
  }
  await assert.rejects(verifiedSignup({ ...session, accountSubject: "different" }, started, publicKey));
  await assert.rejects(verifiedSignup({ ...session, accessToken: await sign(claims, other.privateKey) }, started, publicKey));
  await assert.rejects(verifiedSignup(session, started - 300_000, publicKey));
});

test("closure acceptance and disablement do not count as completed profile cleanup", async () => {
  const started = Date.now() - 90_000;
  const accepted = { state: "closing", requested_at: new Date(started + 1_000).toISOString(),
    closed_at: null, profile_deleted_at: null };
  const closed = { ...accepted, state: "closed", closed_at: new Date(started + 5_000).toISOString() };
  const removed = { ...closed, state: "deleting", profile_deleted_at: new Date(started + 6_000).toISOString() };
  const states = [accepted, closed, removed];
  await confirmCleanup(async () => states.shift(), started, Date.now() + 1_000, async () => {});
  assert.equal(states.length, 0);
  await assert.rejects(confirmCleanup(async () => closed, started, Date.now() + 10), /cleanup unconfirmed/);
  await assert.rejects(confirmCleanup(async () => ({ ...removed, profile_deleted_at: accepted.requested_at }),
    started, Date.now() + 1_000), /Unexpected/);
});

function fixture({ failure } = {}) {
  const calls = [];
  let checkpoint = null;
  const portalSession = { accountSubject: subject, accessToken: "private-bearer" };
  const store = {
    async read() { return checkpoint; },
    async prepareCleanup() {
      calls.push("prepare");
      if (failure === "prepare") throw new Error("Private readiness rejected");
    },
    async save(state) { checkpoint = { ...state }; calls.push(state.closureAccepted ? "closed" : "save"); },
    async markSignup(binding) {
      calls.push("mark");
      assert.deepEqual(binding, { schema_version: 1, run_id: "127", started_at_ms: binding.started_at_ms, subject, session: sid });
      assert.equal(checkpoint.accountSubject, subject);
      if (failure === "marker") throw new Error("Private marker rejected");
    },
    async clear() { assert.equal(checkpoint.closureAccepted, true); calls.push("clear"); checkpoint = null; },
    async close() { calls.push("store closed"); },
  };
  return {
    calls, pending: () => checkpoint,
    operations: {
      openStore: async () => store,
      renterBrowser: async () => { calls.push("browser"); return { page: {}, browser: { async close() { calls.push("browser closed"); } } }; },
      async register(_page, state) {
        calls.push("signup");
        await store.save(state);
        if (failure === "signup") throw new Error("Private signup interrupted");
        state.accountSubject = subject;
        await store.save(state);
        return portalSession;
      },
      async verify(session) { assert.equal(session, portalSession); return { subject, session: sid, expires: Date.now() + 300_000 }; },
      async cleanAccount(_page, session) { assert.equal(session, portalSession); calls.push("submit"); },
      async confirm(submit) {
        await submit();
        if (failure === "closure") throw new Error("Private closure incomplete");
        calls.push("confirmed");
      },
    },
  };
}

test("successful cleanup clears the checkpoint only after the owner confirms profile deletion", async () => {
  const { calls, pending, operations } = fixture();
  const result = await qualifyDisposableCleanup(native, operations);
  assert.deepEqual(result, { schema_version: 1, suite: cleanupSuite, environment: "test", status: "passed",
    phase: "complete", cleanup: { account: "profile_deleted" } });
  assert.equal(pending(), null);
  assert.deepEqual(calls, ["prepare", "browser", "signup", "save", "save", "mark", "submit", "confirmed", "closed", "clear", "browser closed", "store closed"]);
});

test("manual callers, reruns and unwired owner bridges fail before signup", async () => {
  const { calls, operations } = fixture({ failure: "prepare" });
  for (const overrides of [{ GITHUB_EVENT_NAME: "workflow_dispatch" }, { GITHUB_RUN_ATTEMPT: "2" },
    { NIGHTLY_SUITE: "portal-fresh-renter-card" }, { PORTAL_FRESH_RENTER_RECOVERY_SOCKET: "" }]) {
    assert.equal((await qualifyDisposableCleanup({ ...native, ...overrides }, operations)).status, "failed");
  }
  assert.deepEqual(calls, []);
  assert.equal((await qualifyDisposableCleanup(native, operations)).phase, "setup");
  assert.deepEqual(calls, ["prepare", "store closed"]);
});

test("interrupted signup, rejected marker and incomplete cleanup retain the exact checkpoint", async () => {
  for (const phase of ["signup", "marker", "closure"]) {
    const { calls, pending, operations } = fixture({ failure: phase });
    const result = await qualifyDisposableCleanup(native, operations);
    assert.equal(result.status, "failed");
    assert.equal(result.phase, phase);
    assert.equal(result.cleanup.account, "failed");
    assert.equal(pending().closureAccepted, false);
    assert.equal(pending().accountSubject, phase === "signup" ? null : subject);
    assert.equal(calls.includes("submit"), phase === "closure");
    assert.equal(calls.includes("clear"), false);
    assert.ok(!JSON.stringify(result).includes("Private"));
    assert.equal((await qualifyDisposableCleanup(native, operations)).phase, "setup");
    assert.equal(calls.filter(call => call === "signup").length, 1);
  }
});
