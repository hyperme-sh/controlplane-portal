import assert from "node:assert/strict";
import { chmod, mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { recoverFreshRenterCard, runFreshRenterCard } from "./fresh-renter-card.mjs";
import { acceptsTestQuote, freshScopeHeaders, hasModelOutput, matchesLease, paidLease, readInputs, requireSchedule, retryableAdmission, suite, supportsTestModelCheckout, edge, issuer } from "./fresh-renter-contract.mjs";

import { openRecoveryStore } from "./fresh-renter-checkpoint-client.mjs";
import { locateRenterOffer, recoveryStore, renterOffer, settleRenter } from "./fresh-renter-recovery.mjs";

const deviceId = "10000000-0000-4000-8000-000000000000";
const billingId = "20000000-0000-4000-8000-000000000000";
const leaseId = "30000000-0000-4000-8000-000000000000";
const catalogId = "test-model";
const env = {
  GITHUB_ACTIONS: "true",
  GITHUB_EVENT_NAME: "schedule",
  GITHUB_WORKFLOW_REF: "FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_REPOSITORY: "hyperme-sh/controlplane-portal",
  GITHUB_REF: "refs/heads/main",
  NIGHTLY_SUITE: suite,
  PORTAL_FRESH_RENTER_DEVICE_ID: deviceId,
  PORTAL_FRESH_RENTER_CATALOG_ID: catalogId,
  PORTAL_FRESH_RENTER_GATEWAY_REVISION: "a".repeat(40),
};
const address = { line1: "1 Sample Street", city: "Example", state: "NY", postal_code: "10001" };

test("admits only the natural scheduled suite on main before reading inputs", () => {
  assert.doesNotThrow(() => requireSchedule(env));
  for (const override of [
    { GITHUB_EVENT_NAME: "workflow_dispatch" }, { GITHUB_RUN_ATTEMPT: "2" },
    { GITHUB_REF: "refs/pull/287/merge" }, { GITHUB_REPOSITORY: "FyberLabs/infra" },
    { GITHUB_WORKFLOW_REF: "FyberLabs/infra/.github/workflows/renter-loop.yml@refs/heads/main" },
    { NIGHTLY_SUITE: "portal-accounting-browser" }, { DEBUG: "pw:api" },
  ]) {
    assert.throws(() => requireSchedule({ ...env, ...override }), /Scheduled TEST batch/);
  }
});

test("a refused invocation returns a sanitized failure before reading inputs", async () => {
  const result = await runFreshRenterCard({ PORTAL_FRESH_RENTER_ADDRESS_FILE: "private-path-must-not-be-emitted" });
  assert.deepEqual(result, {
    schema_version: 1, suite, environment: "test", status: "failed", phase: "setup",
    cleanup: { lease: "not_started", account: "not_started" },
  });
});

test("accepts one approved lab device, catalog model, Gateway revision and synthetic address", () => {
  assert.deepEqual(readInputs(env, address), { deviceId, catalogId, gatewayRevision: "a".repeat(40), address });
  assert.throws(() => readInputs({ ...env, PORTAL_FRESH_RENTER_DEVICE_ID: "lab-name" }, address));
  assert.throws(() => readInputs({ ...env, PORTAL_FRESH_RENTER_CATALOG_ID: "../other" }, address));
  assert.throws(() => readInputs({ ...env, PORTAL_FRESH_RENTER_GATEWAY_REVISION: "main" }, address));
  assert.throws(() => readInputs(env, { ...address, password: "unexpected" }));
});

test("requires the supported TEST model checkout configuration before signup", () => {
  const config = {
    NEXT_PUBLIC_AUTH_SCOPES_REQUIRED: "true",
    NEXT_PUBLIC_KEYCLOAK_ISSUER: issuer,
    NEXT_PUBLIC_CPEDGE_URL: edge,
    NEXT_PUBLIC_PAYMENT_SERVICE_URL: edge,
    NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE: "false",
  };
  assert.equal(supportsTestModelCheckout(config), true);
  assert.equal(supportsTestModelCheckout({ ...config, NEXT_PUBLIC_PAYMENT_SERVICE_URL: undefined }), true);
  for (const flag of [
    { NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE: "true" }, { NEXT_PUBLIC_PORTAL_INSTALL_MODE: "internal" },
    { NEXT_PUBLIC_KEYCLOAK_ISSUER: "https://auth.hyperme.sh/realms/controlplane" },
    { NEXT_PUBLIC_PAYMENT_SERVICE_URL: "https://api.hyperme.sh" }, { NEXT_PUBLIC_CPEDGE_URL: {} }, { NEXT_PUBLIC_AUTH_SCOPES_REQUIRED: "false" },
  ]) {
    assert.equal(supportsTestModelCheckout({ ...config, ...flag }), false);
  }
  assert.equal(supportsTestModelCheckout({}), false);
});

test("renews the renter scope before expiry and refuses to use a stale bearer", async () => {
  let now = 0;
  const issued = [
    { access_token: "initial", expires_in: 120 },
    { access_token: "renewed", expires_in: 120 },
    { expires_in: 120 },
  ];
  const headers = freshScopeHeaders(deviceId, async () => issued.shift(), () => now);
  assert.deepEqual(await headers(), { Authorization: "Bearer initial", "X-Tenant-ID": deviceId });
  now = 80_000;
  assert.equal((await headers()).Authorization, "Bearer initial");
  now = 90_000;
  assert.equal((await headers()).Authorization, "Bearer renewed");
  now = 180_000;
  await assert.rejects(headers, /Invalid TEST renter scope renewal/);
});

test("rejects live quotes, unrelated intents, zero totals and wrong billing records", () => {
  const quote = {
    status: "pending", currency: "usd", billing_record_id: billingId, publishable_key: "pk_test_synthetic",
    payment_intent_id: "pi_synthetic", client_secret: "pi_synthetic_secret_example", total_cents: 100,
  };
  assert.equal(acceptsTestQuote(quote, billingId), true);
  for (const override of [
    { publishable_key: "pk_live_synthetic" }, { client_secret: "pi_other_secret_example" },
    { total_cents: 0 }, { currency: "cad" }, { billing_record_id: leaseId }, { status: "paid" },
  ]) {
    assert.equal(acceptsTestQuote({ ...quote, ...override }, billingId), false);
  }
});

test("requires the paid, active lease to match the selected device, model and billing record", () => {
  const lease = { id: leaseId, device_id: deviceId, catalog_id: catalogId, kind: "p2_loaded_model" };
  assert.equal(matchesLease(lease, leaseId, { deviceId, catalogId }), true);
  assert.equal(matchesLease({ ...lease, catalog_id: "different-model" }, leaseId, { deviceId, catalogId }), false);
  const payment = { id: leaseId, billing_record_id: billingId, status: "active", payment_status: "paid", payment_currency: "usd" };
  assert.equal(paidLease(payment, leaseId, billingId), true);
  assert.equal(paidLease({ ...payment, status: "starting" }, leaseId, billingId), false);
  assert.equal(paidLease({ ...payment, payment_status: "pending" }, leaseId, billingId), false);
});

test("requires returned assistant text from a completed chat response", () => {
  const choice = { message: { role: "assistant", content: "Hello." }, finish_reason: "stop" };
  const body = { object: "chat.completion", choices: [choice] };
  assert.equal(hasModelOutput(body), true);
  assert.equal(hasModelOutput({ ...body, choices: [{ ...choice, message: { ...choice.message, content: " " } }] }), false);
  assert.equal(hasModelOutput({ ...body, choices: [{ ...choice, finish_reason: "content_filter" }] }), false);
  assert.equal(hasModelOutput({ object: "chat.completion.chunk", choices: [choice] }), false);
});

test("retries a newly active lease only while the Gateway has not admitted it", () => {
  assert.equal(retryableAdmission(403, { error: { code: "lease_not_owned" } }), true);
  assert.equal(retryableAdmission(409, { error: { code: "instance_not_ready", retryable: true } }), true);
  assert.equal(retryableAdmission(409, { error: { code: "instance_not_ready", retryable: false } }), false);
  assert.equal(retryableAdmission(403, { error: { code: "tenant_mismatch" } }), false);
  assert.equal(retryableAdmission(503, {}), false);
});

test("the scheduled recovery command refuses a manual call before touching its directory", async () => {
  const result = await recoverFreshRenterCard({ ...env, GITHUB_EVENT_NAME: "workflow_dispatch",
    PORTAL_FRESH_RENTER_RECOVERY_DIR: "private-path-must-not-be-emitted" });
  assert.deepEqual(result, { schema_version: 1, suite, environment: "test", status: "failed", phase: "recovery",
    cleanup: { lease: "not_started", account: "not_started" } });
});

const recoveredState = {
  version: 1, runId: "123", accountSubject: "test-subject", closureAccepted: false,
  identity: { email: "nightly-renter-" + deviceId + "@test.hyperme.sh", password: "a".repeat(43) + "Aa1-" },
  offer: { tenantId: deviceId, organizationId: billingId, deviceId, catalogId, id: null },
};

test("an interrupted process leaves a private, exclusive checkpoint for its successor", async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "portal-renter-contract-")));
  try {
    const first = await recoveryStore(directory);
    await first.save(recoveredState, { initial: true });
    await assert.rejects(first.save({ ...recoveredState, runId: "124" }, { initial: true }), { code: "EEXIST" });
    await first.close();
    const saved = join(directory, "portal-fresh-renter.json");
    assert.equal((await stat(saved)).mode & 0o777, 0o600);
    const staleDraft = saved + "." + leaseId;
    await writeFile(staleDraft, "interrupted draft", { mode: 0o600 });
    const next = await recoveryStore(directory);
    await assert.rejects(stat(staleDraft), { code: "ENOENT" });
    assert.deepEqual(await next.read(), recoveredState);
    await next.clear();
    assert.equal(await next.read(), null);
    await next.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("offer recovery uses the saved device, catalog, tenant and organization", () => {
  const claim = Buffer.from(JSON.stringify({ tenant_id: deviceId, organization_id: billingId,
    scope_kind: "organization", purpose: "organization" })).toString("base64url");
  assert.deepEqual(renterOffer({ "x-tenant-id": deviceId, authorization: "Bearer token." + claim + ".sig" },
    { kind: "p2_loaded_model", purpose: "renter", catalog_id: catalogId, device_id: deviceId }, { deviceId, catalogId }),
  recoveredState.offer);
  const lease = { id: leaseId, tenant_id: deviceId, renter_organization_id: billingId,
    device_id: deviceId, catalog_id: catalogId, kind: "p2_loaded_model" };
  const other = { ...lease, renter_organization_id: leaseId };
  assert.equal(locateRenterOffer([other, lease], recoveredState.offer), leaseId);
  assert.throws(() => locateRenterOffer([other], recoveredState.offer, { allowMissing: true }));
  assert.throws(() => locateRenterOffer([lease, lease], recoveredState.offer));
  assert.throws(() => locateRenterOffer([], recoveredState.offer));
  assert.equal(locateRenterOffer([], recoveredState.offer, { allowMissing: true }), null);
  assert.throws(() => locateRenterOffer([], { ...recoveredState.offer, id: leaseId }, { allowMissing: true }));
});

test("failed lease cleanup keeps the renter usable and retries account closure independently", async () => {
  const state = structuredClone(recoveredState);
  const cleanup = { lease: "not_started", account: "not_started" };
  const calls = [];
  const store = { save: async value => calls.push(value.offer === null ? "lease saved" : "offer saved"),
    clear: async () => calls.push("clear") };
  await assert.rejects(settleRenter(store, state, cleanup, {
    finishLease: async () => { throw new Error("lease unavailable"); },
    closeAccount: async () => assert.fail("closing this account would lose the only renter authority"),
  }), /lease unavailable/);
  assert.deepEqual(calls, []);
  await assert.rejects(settleRenter(store, state, cleanup, {
    finishLease: async () => calls.push("finish"),
    closeAccount: async () => { throw new Error("closure unavailable"); },
  }), /closure unavailable/);
  assert.deepEqual(calls, ["finish", "lease saved"]);
  await settleRenter(store, state, cleanup, {
    finishLease: async () => assert.fail("lease was already settled"),
    closeAccount: async () => calls.push("close"),
  });
  assert.equal(state.closureAccepted, true);
  assert.equal(cleanup.account, "closure_accepted");
  assert.deepEqual(calls, ["finish", "lease saved", "close", "lease saved", "clear"]);
});

test("the private checkpoint client uses compare-and-swap and submits no caller identity", async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "portal-checkpoint-contract-")));
  const path = join(directory, "checkpoint.sock");
  const revisions = ["1".repeat(64), "2".repeat(64), "3".repeat(64)];
  const operations = [];
  const replies = [
    { revision: null, state: null }, { status: "ready" }, { revision: revisions[0] }, { status: "marker_verified" },
    { revision: revisions[1] }, { revision: revisions[2] },
  ];
  const server = createServer(socket => socket.setEncoding("utf8").once("data", raw => {
    operations.push(JSON.parse(raw));
    socket.end(JSON.stringify(replies.shift()) + "\n");
  }));
  try {
    await new Promise((resolve, reject) => server.once("error", reject).listen(path, resolve));
    await chmod(path, 0o600);
    const env = { PORTAL_FRESH_RENTER_RECOVERY_SOCKET: path };
    await assert.rejects(openRecoveryStore({ ...env, PORTAL_FRESH_RENTER_RECOVERY_DIR: directory }));
    const store = await openRecoveryStore(env);
    assert.equal(await store.read(), null);
    const signup = { schema_version: 1, run_id: "123", started_at_ms: 1800000000000,
      subject: "9dfc960d-d648-45c6-98e3-d9f0974bf101", session: "Opaque_session-54SZ3cP8w" };
    await assert.rejects(store.markSignup(signup));
    await store.prepareCleanup();
    await assert.rejects(store.save(recoveredState));
    await store.save(recoveredState, { initial: true });
    await store.markSignup(signup);
    const closed = { ...recoveredState, offer: null, closureAccepted: true };
    await store.save(closed);
    await store.clear();
    assert.deepEqual(operations, [
      { action: "read" }, { action: "prepare_cleanup" }, { action: "write", expected: null, state: recoveredState },
      { action: "mark_signup", expected: revisions[0], binding: signup },
      { action: "write", expected: revisions[0], state: closed }, { action: "clear", expected: revisions[1] },
    ]);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
