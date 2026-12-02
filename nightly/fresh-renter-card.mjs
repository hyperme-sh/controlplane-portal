import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  acceptsTestQuote, edge, freshScopeHeaders, gateway, hasModelOutput, issuer, matchesLease, paidLease,
  portal, readInputs, requireSchedule, requireValue, retryableAdmission, suite, supportsTestModelCheckout, uuid,
} from "./fresh-renter-contract.mjs";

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

async function register(page, identity, run) {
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
  run.registrationSubmitted = true;
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await page.waitForURL(atAgeAction);
  await acceptAge(page);
  await page.waitForURL(url => url.origin === portal && url.pathname === "/dashboard/hypermesh/enroll");
  run.accountSubject = (await renterSession(page, identity.email)).accountSubject;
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

async function openLease(page, inputs, run) {
  await page.getByRole("button", { name: "Join as a renter", exact: true }).click();
  await page.getByText("Tenant session ready.", { exact: true }).waitFor();
  await page.goto(portal + "/dashboard/hypermesh/renter/checkout/" + encodeURIComponent(inputs.catalogId));
  const host = page.getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "online", exact: true }) })
    .filter({ has: page.getByRole("cell", { name: "selling", exact: true }) })
    .locator('input[type="radio"][value="' + inputs.deviceId + '"]');
  await host.check();
  const [response] = await Promise.all([
    page.waitForResponse(signal => signal.url() === edge + leasePath && signal.request().method() === "POST"),
    page.getByRole("button", { name: "Review USD lease", exact: true }).click(),
  ]);
  requireValue(response.ok(), "TEST lease offer failed");
  const offer = await response.json();
  const request = response.request();
  const tenant = await request.headerValue("x-tenant-id");
  requireValue(uuid.test(tenant ?? "") && offer.tenant_id === tenant && uuid.test(offer.renter_organization_id ?? ""),
    "Missing scoped renter authority");
  if (uuid.test(offer.id ?? "")) {
    const scope = { tenant_id: tenant, organization_id: offer.renter_organization_id };
    run.lease = {
      id: offer.id,
      headers: freshScopeHeaders(tenant, () => renewRenterScope(page, run, scope)),
    };
  }
  requireValue(matchesLease(offer, run.lease?.id, inputs) && offer.status === "offered"
    && uuid.test(offer.billing_record_id ?? ""), "TEST lease offer did not bind the selected lab model");
  return offer.billing_record_id;
}

async function renewRenterScope(page, run, scope) {
  const session = await renterSession(page, run.email);
  requireValue(session.accountSubject === run.accountSubject, "TEST renter account changed");
  const response = await page.request.post(edge + "/auth/scoped-session", {
    ...apiOptions,
    headers: { Authorization: "Bearer " + session.accessToken, "X-Tenant-ID": scope.tenant_id },
    data: scope,
  });
  requireValue(response.ok(), "Could not renew the TEST renter scope");
  return response.json();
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

async function cleanAccount(page, identity, run) {
  const session = await recoverRenterSession(page, identity);
  requireValue(!run.accountSubject || session.accountSubject === run.accountSubject, "TEST renter account changed");
  const response = await page.request.post(edge + "/api/v1/me/account-closure", {
    ...apiOptions, headers: { Authorization: "Bearer " + session.accessToken },
    data: { confirmation: "CLOSE MY ACCOUNT" },
  });
  requireValue(response.status() === 202, "TEST account closure unavailable");
  const result = await response.json();
  requireValue(result.subject === session.accountSubject && result.source === "self_service"
    && ["closing", "closed", "deleting", "deleted"].includes(result.state), "TEST account closure unconfirmed");
}

export async function runFreshRenterCard(env) {
  let phase = "setup";
  let browser;
  let context;
  let page;
  let identity;
  const state = {};
  const cleanup = { lease: "not_started", account: "not_started" };
  const result = { schema_version: 1, suite, environment: "test", status: "failed", phase, cleanup };
  try {
    requireSchedule(env);
    const address = JSON.parse(await readFile(env.PORTAL_FRESH_RENTER_ADDRESS_FILE, "utf8"));
    const inputs = readInputs(env, address);
    const { chromium } = await import("playwright");
    identity = { email: "nightly-renter-" + randomUUID() + "@test.hyperme.sh", password: randomBytes(32).toString("base64url") + "Aa1-" };
    state.email = identity.email;
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({ serviceWorkers: "block" });
    page = await context.newPage();
    page.setDefaultTimeout(30_000);
    // Reject navigations before credentials can reach an unrelated origin.
    await page.route("**/*", route => {
      const request = route.request();
      const topLevel = request.isNavigationRequest() && request.frame() === page.mainFrame();
      const origin = new URL(request.url()).origin;
      return topLevel && ![portal, new URL(issuer).origin].includes(origin) ? route.abort() : route.continue();
    });
    await verifyPortalSetup(page);
    await gatewayRevision(page.request, inputs.gatewayRevision);
    phase = "signup";
    await register(page, identity, state);
    phase = "offer";
    const billing = await openLease(page, inputs, state);
    phase = "payment";
    await pay(page, billing, inputs.address);
    phase = "lease";
    await waitForLease(page.request, state.lease, row => matchesLease(row, state.lease.id, inputs) && row.status === "active");
    const payment = await page.request.get(edge + leasePath + "/" + state.lease.id + "/payment", {
      ...apiOptions, headers: await state.lease.headers(),
    });
    requireValue(payment.ok() && paidLease(await payment.json(), state.lease.id, billing),
      "Plane did not confirm the Stripe TEST payment");
    phase = "model";
    await completeModel(page.request, state.lease, inputs);
    result.payment = "test_card_paid";
    result.lease = "active";
    result.admission = "ed25519_only_gateway";
    result.model_output = "nonempty";
    result.gateway_revision = inputs.gatewayRevision;
    phase = "complete";
  } catch {
    // Browser and provider errors can contain URLs, credentials and field values.
  } finally {
    if (state.lease) {
      cleanup.lease = "failed";
      try { await cleanLease(page.request, state.lease); cleanup.lease = "finished"; } catch {}
    }
    if (state.registrationSubmitted) {
      cleanup.account = "failed";
      try { await cleanAccount(page, identity, state); cleanup.account = "closure_accepted"; } catch {}
    }
    try { await browser?.close(); } catch { if (phase === "complete") phase = "browser_cleanup"; }
  }
  const cleanupOK = cleanup.lease === "finished" && cleanup.account === "closure_accepted";
  result.phase = phase === "complete" && !cleanupOK ? "cleanup" : phase;
  if (result.phase === "complete") result.status = "passed";
  return result;
}

if (import.meta.main) {
  const result = await runFreshRenterCard(process.env);
  process.stdout.write(JSON.stringify(result) + "\n");
  if (result.status !== "passed") process.exitCode = 1;
}
