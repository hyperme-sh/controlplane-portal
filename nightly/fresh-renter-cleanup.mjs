import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { openRecoveryStore } from "./fresh-renter-checkpoint-client.mjs";
import { issuer, requireSchedule, requireValue, uuid } from "./fresh-renter-contract.mjs";
import { recoveryRun } from "./fresh-renter-recovery.mjs";

export const cleanupSuite = "portal-disposable-renter-cleanup";
const keys = createRemoteJWKSet(new URL(issuer + "/protocol/openid-connect/certs"), { timeoutDuration: 5_000 });
const signupWindow = 300_000;
const date = value => typeof value === "string" ? Date.parse(value) : Number.NaN;

export async function verifiedSignup(session, started, keySet = keys) {
  const { payload } = await jwtVerify(session.accessToken, keySet, {
    issuer, algorithms: ["RS256"], requiredClaims: ["sub", "sid", "iat", "exp"],
  });
  const now = Date.now();
  requireValue(now - signupWindow <= started && started <= now && payload.iat >= Math.floor(started / 1000)
    && payload.iat <= Math.floor(now / 1000) && payload.azp === "controlplane-frontend" && payload.typ === "Bearer"
    && payload.sub === session.accountSubject && uuid.test(payload.sub)
    && typeof payload.sid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(payload.sid),
  "Fresh native TEST Portal signup required");
  return { subject: payload.sub, session: payload.sid, expires: payload.exp * 1000 };
}

export async function confirmCleanup(submit, started, deadline, pause = setTimeout) {
  while (Date.now() < deadline) {
    const status = await submit();
    const requested = date(status.requested_at);
    const closed = status.closed_at === null ? null : date(status.closed_at);
    const removed = status.profile_deleted_at === null ? null : date(status.profile_deleted_at);
    requireValue(requested >= started && (closed === null || closed >= requested)
      && (removed === null || closed !== null && removed >= closed), "Unexpected disposable renter closure status");
    if (["deleting", "deleted"].includes(status.state) && removed !== null && Date.now() < deadline) return;
    const remaining = deadline - Date.now();
    if (remaining > 0) await pause(Math.min(5_000, remaining));
  }
  throw new Error("Disposable renter cleanup unconfirmed");
}

export async function qualifyDisposableCleanup(env, { renterBrowser, register, cleanAccount,
  openStore = openRecoveryStore, verify = verifiedSignup, confirm = confirmCleanup }) {
  const result = { schema_version: 1, suite: cleanupSuite, environment: "test", status: "failed", phase: "setup",
    cleanup: { account: "not_started" } };
  let store;
  let browser;
  try {
    requireSchedule(env, cleanupSuite);
    requireValue(recoveryRun.test(env.GITHUB_RUN_ID ?? "") && env.PORTAL_FRESH_RENTER_RECOVERY_SOCKET
      && !env.PORTAL_FRESH_RENTER_RECOVERY_DIR, "Private scheduled TEST cleanup binding required");
    store = await openStore(env);
    requireValue(!await store.read(), "TEST renter recovery is pending");
    await store.prepareCleanup();
    const state = { version: 1, runId: env.GITHUB_RUN_ID, accountSubject: null, offer: null, closureAccepted: false,
      identity: { email: "nightly-renter-" + randomUUID() + "@test.hyperme.sh",
        password: randomBytes(32).toString("base64url") + "Aa1-" } };
    const context = await renterBrowser();
    browser = context.browser;
    const started = Date.now();
    result.phase = "signup";
    result.cleanup.account = "failed";
    const portalSession = await register(context.page, state, store);
    result.phase = "marker";
    const binding = await verify(portalSession, started);
    requireValue(state.accountSubject === binding.subject, "TEST renter checkpoint subject differs");
    await store.markSignup({ schema_version: 1, run_id: state.runId, started_at_ms: started,
      subject: binding.subject, session: binding.session });
    result.phase = "closure";
    // User's exact self-service POST reads the admitted job on repeat calls.
    // Keep using the signup token after User disables the native account.
    const deadline = Math.min(Date.now() + 180_000, binding.expires - 30_000);
    await confirm(() => cleanAccount(context.page, portalSession), started, deadline);
    await store.save({ ...state, closureAccepted: true });
    await store.clear();
    result.phase = "complete";
    result.cleanup.account = "profile_deleted";
    result.status = "passed";
  } catch {
    // Preserve the owner checkpoint and never emit provider responses or credentials.
  } finally {
    for (const resource of [browser, store]) {
      try { await resource?.close(); } catch { result.status = "failed"; }
    }
    if (result.status === "failed" && result.phase === "complete") result.phase = "cleanup";
  }
  return result;
}
