import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  acceptsTestQuote, edge, freshScopeHeaders, gateway, hasModelOutput, issuer, matchesLease, paidLease,
  portal, readInputs, requireSchedule, requireValue, retryableAdmission, suite, supportsTestModelCheckout, uuid,
} from "./fresh-renter-contract.mjs";
import { locateRenterOffer, recoveryRun, renterOffer, settleRenter } from "./fresh-renter-recovery.mjs";
import { openRecoveryStore } from "./fresh-renter-checkpoint-client.mjs";
import { qualifyDisposableCleanup } from "./fresh-renter-cleanup.mjs";

const enroll = "/dashboard/hypermesh/enroll?as=renter";
const leasePath = "/api/v1/hypermesh/leases";
const apiOptions = { maxRedirects: 0, timeout: 30_000 };
const terminal = new Set(["ended", "failed", "refunded"]);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function onTestRealm(url, step) {
  const parsed = new URL(url);
  return parsed.origin + parsed.pathname === issuer + "/login-actions/" + step;
}

async function testRealmForm(page, input, step) {
  await input.waitFor();
  requireValue(new URL(page.url()).href.startsWith(issuer + "/"), "Unexpected signup origin");
  const action = await input.evaluate(element => element.form?.method === "post" ? element.form.action : "");
  requireValue(action && onTestRealm(action, step), "Unexpected TEST signup form");
}

function atAgeAction(url) {
  return onTestRealm(url, "required-action") && url.searchParams.get("execution") === "TERMS_AND_CONDITIONS";
}

async function acceptAge(page) {
  const accept = page.getByRole("button", { name: "Accept", exact: true });
  await testRealmForm(page, accept, "required-action");
  await accept.click();
}

async function verifyPortalSetup(page) {
  const publicPage = portal + "/signed-out";
  const response = await page.goto(publicPage);
  requireValue(response?.ok() && page.url() === publicPage, "TEST Portal configuration unavailable");
  const json = await page.locator("script#portal-public-config[type='application/json']").textContent();
  requireValue(supportsTestModelCheckout(JSON.parse(json)), "TEST Portal does not offer certified model card checkout");
}

async function register(page, state, store) {
  const { identity } = state;
  await page.goto(portal + "/signup?callbackUrl=" + encodeURIComponent(enroll));
  const link = page.getByRole("link", { name: "Register", exact: true });
  await link.waitFor();
  const href = await link.getAttribute("href");
  requireValue(href && onTestRealm(new URL(href, page.url()), "registration"), "Unexpected TEST registration link");
  await link.click();
  const email = page.locator("#email");
  await testRealmForm(page, email, "registration");
  await page.locator("#firstName").fill("TEST");
  await page.locator("#lastName").fill("Renter");
  await email.fill(identity.email);
  const username = page.locator("#username");
  if (await username.isVisible()) await username.fill(identity.email);
  await page.locator("#password").fill(identity.password);
  await page.locator("#password-confirm").fill(identity.password);
  await store.save(state, { initial: true });
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await page.waitForURL(atAgeAction);
  await acceptAge(page);
  await page.waitForURL(url => url.origin === portal && url.pathname === "/dashboard/hypermesh/enroll");
  const session = await renterSession(page, identity.email);
  state.accountSubject = session.accountSubject;
  await store.save(state);
  return session;
}

async function renterSession(page, email) {
  const response = await page.request.get(portal + "/api/auth/session", apiOptions);
  requireValue(response.ok(), "TEST renter session unavailable");
  const session = await response.json();
  requireValue(session.user?.email === email && typeof session.accountSubject === "string"
    && session.accountSubject.length > 0 && typeof session.accessToken === "string"
    && session.accessToken.length > 0 && !session.authError, "Fresh TEST renter session unavailable");
  return session;
}

async function openLease(page, inputs, state, store) {
  await page.getByRole("button", { name: "Join as a renter", exact: true }).click();
  await page.getByText("Tenant session ready.", { exact: true }).waitFor();
  await page.goto(portal + "/dashboard/hypermesh/renter/checkout/" + encodeURIComponent(inputs.catalogId));
  const host = page.getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "online", exact: true }) })
    .filter({ has: page.getByRole("cell", { name: "selling", exact: true }) })
    .locator('input[type="radio"][value="' + inputs.deviceId + '"]');
  await host.check();
  const url = edge + leasePath;
  await page.route(url, async route => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    try {
      // Persist the scoped offer before Plane can create it, even when no response reaches the browser.
      requireValue(!state.offer, "TEST offer already submitted");
      const request = route.request();
      const offer = renterOffer(await request.allHeaders(), request.postDataJSON(), inputs);
      requireValue(!state.offer, "TEST offer already submitted");
      state.offer = offer;
      await store.save(state);
    } catch {
      await route.abort();
      return;
    }
    await route.continue();
  });
  const [response] = await Promise.all([
    page.waitForResponse(signal => signal.url() === url && signal.request().method() === "POST"),
    page.getByRole("button", { name: "Review USD lease", exact: true }).click(),
  ]);
  requireValue(response.ok() && state.offer, "TEST lease offer failed");
  const offer = await response.json();
  const id = locateRenterOffer([offer], state.offer);
  state.offer.id = id;
  await store.save(state);
  requireValue(offer.status === "offered" && uuid.test(offer.billing_record_id ?? ""),
    "TEST lease offer did not bind the selected lab model");
  return offer.billing_record_id;
}

function scopedLease(page, state, { tenantId, organizationId, id }) {
  return { id, headers: freshScopeHeaders(tenantId, async () => {
    const session = await renterSession(page, state.identity.email);
    requireValue(session.accountSubject === state.accountSubject, "TEST renter account changed");
    const response = await page.request.post(edge + "/auth/scoped-session", {
      ...apiOptions,
      headers: { Authorization: "Bearer " + session.accessToken, "X-Tenant-ID": tenantId },
      data: { tenant_id: tenantId, organization_id: organizationId },
    });
    requireValue(response.ok(), "Could not renew the TEST renter scope");
    return response.json();
  }) };
}

async function pay(page, billingId, address) {
  const section = page.getByRole("region", { name: "Lease payment" });
  for (const [label, field] of [["Address", "line1"], ["City", "city"], ["State (two letters)", "state"], ["ZIP code", "postal_code"]]) {
    await section.getByLabel(label, { exact: true }).fill(address[field]);
  }
  const url = edge + "/api/v1/payments/usd/lease-payments/" + billingId + "/card-payment";
  const [response] = await Promise.all([
    page.waitForResponse(signal => signal.url() === url && signal.request().method() === "POST"),
    section.getByRole("button", { name: "Review payment", exact: true }).click(),
  ]);
  requireValue(response.ok() && acceptsTestQuote(await response.json(), billingId), "Payment did not issue a Stripe TEST card quote");

  const frame = section.frameLocator('[aria-label="Card details"] iframe[src^="https://js.stripe.com/"]');
  // Stripe's documented sandbox Visa, used only after Payment proves TEST mode.
  await frame.locator('[name="cardnumber"]').fill("4242424242424242");
  const year = (new Date().getUTCFullYear() + 2) % 100;
  await frame.locator('[name="exp-date"]').fill("12" + String(year).padStart(2, "0"));
  await frame.locator('[name="cvc"]').fill("123");
  await section.getByRole("button", { name: /^Pay USD / }).click();
  await section.getByText("Paid", { exact: true }).waitFor({ timeout: 120_000 });
}

async function leaseState(api, lease) {
  const response = await api.get(edge + leasePath + "/" + lease.id, { ...apiOptions, headers: await lease.headers() });
  requireValue(response.ok(), "TEST lease status unavailable");
  return response.json();
}

async function waitForLease(api, lease, predicate) {
  const deadline = Date.now() + 180_000;
  do {
    const row = await leaseState(api, lease);
    if (predicate(row)) return row;
    await delay(3000);
  } while (Date.now() < deadline);
  throw new Error("TEST lease did not reach its expected state");
}

async function gatewayRevision(api, expected) {
  const response = await api.get(gateway + "/version", { ...apiOptions, headers: { "Cache-Control": "no-cache" } });
  requireValue(response.ok() && (await response.json()).git_sha === expected, "Unexpected TEST Gateway revision");
}

async function completeModel(api, lease, inputs) {
  await gatewayRevision(api, inputs.gatewayRevision);
  const deadline = Date.now() + 90_000;
  const data = { model: inputs.catalogId, messages: [{ role: "user", content: "Say hello in one short sentence." }], max_tokens: 32, stream: false };
  for (;;) {
    const { Authorization } = await lease.headers();
    const headers = { Authorization, "X-Hypermesh-Lease-Id": lease.id };
    const response = await api.post(gateway + "/v1/chat/completions", { ...apiOptions, headers, data, timeout: 90_000 });
    if (response.ok()) {
      requireValue(hasModelOutput(await response.json()), "Gateway did not return model output for the paid TEST lease");
      break;
    }
    requireValue(Date.now() < deadline && retryableAdmission(response.status(), await response.json()),
      "Gateway did not admit the paid TEST lease");
    await delay(5000);
  }
  await gatewayRevision(api, inputs.gatewayRevision);
}

async function cleanLease(api, lease) {
  if (!lease) return;
  const row = await waitForLease(api, lease, value => terminal.has(value.status)
    || ["active", "offered"].includes(value.status));
  if (terminal.has(row.status)) return;
  const action = row.status === "active" ? "complete" : "close";
  const response = await api.post(edge + leasePath + "/" + lease.id + "/" + action, {
    ...apiOptions, headers: await lease.headers(), data: {},
  });
  requireValue(response.ok(), "TEST lease cleanup failed");
  await waitForLease(api, lease, value => terminal.has(value.status));
}

async function recoverRenterSession(page, identity) {
  try {
    return await renterSession(page, identity.email);
  } catch {
    const atAccount = url => url.origin === portal && url.pathname === "/dashboard/hypermesh/account";
    await page.goto(portal + "/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Faccount");
    await page.waitForURL(url => atAccount(url) || atAgeAction(url)
      || url.origin + url.pathname === issuer + "/protocol/openid-connect/auth"
      || onTestRealm(url, "authenticate"));
    const url = new URL(page.url());
    if (!atAccount(url) && !atAgeAction(url)) {
      const password = page.locator("#password");
      await testRealmForm(page, password, "authenticate");
      await page.locator("#username").fill(identity.email);
      await password.fill(identity.password);
      await page.locator("#kc-login").click();
      await page.waitForURL(target => atAccount(target) || atAgeAction(target));
    }
    if (atAgeAction(new URL(page.url()))) await acceptAge(page);
    await page.waitForURL(atAccount);
    return renterSession(page, identity.email);
  }
}

async function cleanAccount(page, session) {
  const response = await page.request.post(edge + "/api/v1/me/account-closure", {
    ...apiOptions, headers: { Authorization: "Bearer " + session.accessToken },
    data: { confirmation: "CLOSE MY ACCOUNT" },
  });
  requireValue(response.status() === 202, "TEST account closure unavailable");
  const result = await response.json();
  requireValue(result.subject === session.accountSubject && result.source === "self_service"
    && ["closing", "closed", "deleting", "deleted"].includes(result.state), "TEST account closure unconfirmed");
  return result;
}

async function renterBrowser() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await page.route("**/*", route => {
      const request = route.request();
      const topLevel = request.isNavigationRequest() && request.frame() === page.mainFrame();
      const origin = new URL(request.url()).origin;
      return topLevel && ![portal, new URL(issuer).origin].includes(origin) ? route.abort() : route.continue();
    });
    return { browser, page };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function recover(page, state, store, cleanup, { allowMissing = false } = {}) {
  await settleRenter(store, state, cleanup, {
    async finishLease(offer) {
      const session = await recoverRenterSession(page, state.identity);
      requireValue(session.accountSubject === state.accountSubject, "TEST renter account changed");
      const lease = scopedLease(page, state, offer);
      const response = await page.request.get(edge + leasePath, { ...apiOptions, headers: await lease.headers() });
      requireValue(response.ok(), "TEST renter lease list unavailable");
      lease.id = locateRenterOffer(await response.json(), offer, { allowMissing });
      if (lease.id) await cleanLease(page.request, lease);
    },
    async closeAccount() {
      const session = await recoverRenterSession(page, state.identity);
      requireValue(!state.accountSubject || session.accountSubject === state.accountSubject, "TEST renter account changed");
      if (!state.accountSubject) {
        state.accountSubject = session.accountSubject;
        await store.save(state);
      }
      await cleanAccount(page, session);
    },
  });
}

export async function recoverFreshRenterCard(env) {
  const cleanup = { lease: "not_started", account: "not_started" };
  const result = { schema_version: 1, suite, environment: "test", status: "failed", phase: "recovery", cleanup };
  let browser;
  let store;
  try {
    requireSchedule(env);
    requireValue(recoveryRun.test(env.GITHUB_RUN_ID ?? ""), "Scheduled run identifier required");
    store = await openRecoveryStore(env);
    const state = await store.read();
    if (state) {
      let page;
      if (!state.closureAccepted) ({ browser, page } = await renterBrowser());
      // With the predecessor job ended, an authoritative empty renter lease list
      // can resolve an offer that was checkpointed but never reached Plane.
      await recover(page, state, store, cleanup, { allowMissing: BigInt(env.GITHUB_RUN_ID) > BigInt(state.runId) });
    }
    result.status = "passed";
  } catch {
    // The private checkpoint remains available for the next scheduled attempt.
  } finally {
    try {
      await browser?.close();
    } catch { result.status = "failed"; }
    try { await store?.close(); } catch { result.status = "failed"; }
  }
  return result;
}

export async function runFreshRenterCard(env) {
  let phase = "setup";
  let browser;
  let page;
  let store;
  let state;
  const cleanup = { lease: "not_started", account: "not_started" };
  const result = { schema_version: 1, suite, environment: "test", status: "failed", phase, cleanup };
  try {
    requireSchedule(env);
    requireValue(recoveryRun.test(env.GITHUB_RUN_ID ?? ""), "Scheduled run identifier required");
    store = await openRecoveryStore(env);
    requireValue(!await store.read(), "TEST renter recovery is pending");
    const address = JSON.parse(await readFile(env.PORTAL_FRESH_RENTER_ADDRESS_FILE, "utf8"));
    const inputs = readInputs(env, address);
    state = {
      version: 1,
      runId: env.GITHUB_RUN_ID,
      identity: { email: "nightly-renter-" + randomUUID() + "@test.hyperme.sh",
        password: randomBytes(32).toString("base64url") + "Aa1-" },
      accountSubject: null,
      offer: null,
      closureAccepted: false,
    };
    ({ browser, page } = await renterBrowser());
    await verifyPortalSetup(page);
    await gatewayRevision(page.request, inputs.gatewayRevision);
    phase = "signup";
    await register(page, state, store);
    phase = "offer";
    const billing = await openLease(page, inputs, state, store);
    const lease = scopedLease(page, state, state.offer);
    phase = "payment";
    await pay(page, billing, inputs.address);
    phase = "lease";
    await waitForLease(page.request, lease, row => matchesLease(row, lease.id, inputs) && row.status === "active");
    const payment = await page.request.get(edge + leasePath + "/" + lease.id + "/payment", {
      ...apiOptions, headers: await lease.headers(),
    });
    requireValue(payment.ok() && paidLease(await payment.json(), lease.id, billing),
      "Plane did not confirm the Stripe TEST payment");
    phase = "model";
    await completeModel(page.request, lease, inputs);
    result.payment = "test_card_paid";
    result.lease = "active";
    result.admission = "ed25519_only_gateway";
    result.model_output = "nonempty";
    result.gateway_revision = inputs.gatewayRevision;
    phase = "complete";
  } catch {
    // Browser and provider errors can contain URLs, credentials and field values.
  } finally {
    try {
      const saved = state && await store?.read();
      if (saved && saved.identity.email === state.identity.email) await recover(page, saved, store, cleanup);
    } catch {
      // Failed or ambiguous cleanup retains the private checkpoint.
    }
    try { await browser?.close(); } catch { if (phase === "complete") phase = "browser_cleanup"; }
    try { await store?.close(); } catch { if (phase === "complete") phase = "cleanup"; }
  }
  const cleanupOK = cleanup.lease === "finished" && cleanup.account === "closure_accepted";
  result.phase = phase === "complete" && !cleanupOK ? "cleanup" : phase;
  if (result.phase === "complete") result.status = "passed";
  return result;
}

export function runDisposableCleanup(env) {
  return qualifyDisposableCleanup(env, { renterBrowser, register, cleanAccount });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const result = args.length === 0 ? await runFreshRenterCard(process.env)
    : args.length === 1 && args[0] === "--recover" ? await recoverFreshRenterCard(process.env)
      : args.length === 1 && args[0] === "--qualify-cleanup" ? await runDisposableCleanup(process.env) : null;
  if (result) process.stdout.write(JSON.stringify(result) + "\n");
  if (result?.status !== "passed") process.exitCode = 1;
}
