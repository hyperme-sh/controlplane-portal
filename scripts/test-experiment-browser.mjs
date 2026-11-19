// Real product pages and provider forms; scheduled central CI only.
import assert from "node:assert/strict";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { checkExperimentExpiry } from "./experiment-expiry-probes.mjs";
import { checkExperimentIsolation } from "./experiment-isolation-probes.mjs";
import { loadExperimentBrowserFixture, scheduledExperiments, completeExperimentLogin } from "./experiment-browser-fixture.mjs";
const cases = [];
const report = (status, reason) => console.log(JSON.stringify({ schema_version: 1, status, ...(reason ? { reason } : {}), cases }));
if (!scheduledExperiments(process.env)) { report("blocked", "scheduled-infra-context-required"); process.exitCode = 78; }
else {
  let browser, context, page, fixture, secondContext, secondPage, status = "failed", reason = "experiment-browser-unavailable";
  try {
    fixture = await loadExperimentBrowserFixture(process.env.NIGHTLY_FLAGS_BROWSER_FIXTURE_FILE);
    const output = process.env.NIGHTLY_FLAGS_OBSERVATIONS_FILE;
    assert.ok(output && output.startsWith("/") && dirname(resolve(output)) === dirname(resolve(process.env.NIGHTLY_FLAGS_BROWSER_FIXTURE_FILE)));
    reason = "browser-launch-failed";
    const { chromium } = await import("@playwright/test");
    browser = await chromium.launch({ headless: true });
    reason = "browser-context-unavailable";
    context = await browser.newContext();
    page = await context.newPage(); page.setDefaultTimeout(30000);
    const evaluations = [], events = [], pending = new Set();
    page.on("response", response => {
      const work = (async () => {
        if (response.url() !== fixture.site_origin + "/api/experiments/consumer" || response.request().method() !== "POST" || !response.ok()) return;
        const body = response.request().postDataJSON(), result = await response.json();
        if (body.action === "evaluate") evaluations.push(result);
        if (["exposure", "conversion"].includes(body.action) && result.accepted === true) {
          const payload = JSON.parse(Buffer.from(body.display.split(".")[1], "base64url")).payload;
          events.push({ event_id: body.eventId, event_type: body.action === "exposure" ? "experiment.exposure.v1" : "experiment.conversion.v2",
            assignment_hash: payload.assignment_hash, variant: payload.variant });
        }
      })(); pending.add(work); void work.catch(() => {}).finally(() => pending.delete(work));
    });
    async function until(check) { const end = Date.now() + 45000; while (!check()) { if (Date.now() >= end) throw Error("Product observation unavailable"); await page.waitForTimeout(100); } }
    reason = "portal-navigation-failed";
    await page.goto(fixture.site_origin);
    reason = "anonymous-consent-unavailable";
    await page.getByRole("button", { name: "Allow page experiments and product analytics", exact: true }).click();
    reason = "anonymous-exposure-unavailable";
    await until(() => evaluations.length && events.some(e => e.event_type === "experiment.exposure.v1"));
    const original = evaluations.at(-1); assert.match(original.cohort, /^[a-f0-9]{64}$/); assert.equal(original.tenant, fixture.tenant);
    assert.equal(events.at(-1).assignment_hash, original.cohort);
    cases.push({ name: "anonymous-visible-exposure", status: "passed" });
    reason = "experiment-browser-unavailable";
    const login = await context.newPage(); login.setDefaultTimeout(30000); await login.goto(fixture.login.url);
    for (const step of fixture.login.steps) {
      await login.waitForURL(url => url.origin === step.origin);
      assert.equal(new URL(login.url()).origin, step.origin);
      const target = login.locator(step.selector);
      if (step.action === "fill") await target.fill(fixture.login.credentials[step.credential]); else await target.click();
    }
    await completeExperimentLogin(login, fixture);
    const sessionResponse = await login.request.get(fixture.site_origin + "/api/auth/session");
    assert.equal(sessionResponse.ok(), true); assert.equal((await sessionResponse.json()).accountSubject, fixture.expected_subject);
    await login.close();
    const count = evaluations.length; await page.goto(fixture.site_origin + "/dashboard");
    await until(() => evaluations.length > count && evaluations.at(-1).tenant === fixture.tenant);
    assert.equal(evaluations.at(-1).cohort, original.cohort); assert.equal(evaluations.at(-1).variant, original.variant);
    cases.push({ name: "native-signin-preserves-assignment", status: "passed" });
    await until(() => events.some(e => e.event_type === "experiment.conversion.v2"));
    const conversion = events.find(e => e.event_type === "experiment.conversion.v2");
    assert.equal(conversion.assignment_hash, original.cohort); assert.equal(conversion.variant, original.variant);
    cases.push({ name: "workspace-open-retains-original-attribution", status: "passed" });
    await Promise.allSettled([...pending]);
    // Only the separate CI telemetry verifier receives these pseudonymous IDs.
    // Never upload this private file or authentication material as an artifact.
    const file = await open(output, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await file.writeFile(JSON.stringify({ version: 1, events: events.slice(0, 32) })); } finally { await file.close(); }
    const previous = evaluations.length; await page.reload();
    await until(() => evaluations.length > previous);
    assert.equal(evaluations.at(-1).cohort, original.cohort);
    cases.push({ name: "refresh-preserves-assignment", status: "passed" });
    const expiryCases = ["browser-display-expires-offline", "browser-display-recovers-online"];
    try {
      await page.bringToFront();
      await checkExperimentExpiry({
        assignment: original, latest: () => evaluations.at(-1), now: Date.now,
        offline: value => context.setOffline(value), wait: milliseconds => page.waitForTimeout(milliseconds),
        label: async variant => {
          const heading = page.getByRole("heading", { level: 1, name: variant === "welcome" ? "Welcome to your workspace" : /^(Your workspace|Overview)$/, exact: true });
          await heading.waitFor({ state: "visible", timeout: 5000 });
        },
        recover: async before => {
          await until(() => evaluations.at(-1)?.expiresAt > before.expiresAt && evaluations.at(-1)?.cohort === original.cohort);
          return evaluations.at(-1);
        },
        passed: name => cases.push({ name, status: "passed" }),
      });
    } catch {
      let failed = false;
      for (const name of expiryCases) {
        if (cases.some(row => row.name === name)) continue;
        cases.push({ name, status: failed ? "blocked" : "failed" }); failed = true;
      }
      reason = "browser-display-expiry-failed";
    }
    const isolationCases = ["second-tenant-native-assignment", "cross-tenant-displays-refused", "cross-tenant-selection-refused", "tenant-scopes-preserved-after-refusal"];
    let isolationReady = false;
    try {
      const second = fixture.isolation;
      assert.ok(second, "Second declared tenant fixture unavailable");
      secondContext = await browser.newContext(); secondPage = await secondContext.newPage(); secondPage.setDefaultTimeout(30000);
      const secondEvaluations = [], secondExposures = [];
      secondPage.on("response", response => {
        const work = (async () => {
          if (response.url() !== fixture.site_origin + "/api/experiments/consumer" || response.request().method() !== "POST" || !response.ok()) return;
          const body = response.request().postDataJSON(), value = await response.json();
          if (body.action === "evaluate") secondEvaluations.push(value);
          if (body.action === "exposure" && value.accepted === true) secondExposures.push(body);
        })(); pending.add(work); void work.catch(() => {}).finally(() => pending.delete(work));
      });
      await secondPage.goto(second.login.url);
      for (const step of second.login.steps) {
        await secondPage.waitForURL(url => url.origin === step.origin);
        assert.equal(new URL(secondPage.url()).origin, step.origin);
        const target = secondPage.locator(step.selector);
        if (step.action === "fill") await target.fill(second.login.credentials[step.credential]); else await target.click();
      }
      await completeExperimentLogin(secondPage, { ...second, site_origin: fixture.site_origin });
      const native = await secondContext.request.get(fixture.site_origin + "/api/auth/session");
      assert.equal(native.status(), 200); assert.equal((await native.json()).accountSubject, second.expected_subject);
      // Select through the product UI; no storage or authority injection.
      await secondPage.getByRole("combobox", { name: "Current tenant", exact: true }).click();
      await secondPage.locator(`[role="option"][data-tenant-id="${second.tenant}"]`).click();
      await secondPage.getByRole("button", { name: "Allow page experiments and product analytics", exact: true }).click();
      await until(() => secondEvaluations.some(row => row.tenant === second.tenant) && secondExposures.some(row => row.tenant === second.tenant));
      const shown = secondEvaluations.at(-1);
      assert.equal(shown.tenant, second.tenant); assert.match(shown.cohort, /^[a-f0-9]{64}$/);
      const reported = JSON.parse(Buffer.from(secondExposures.at(-1).display.split(".")[1], "base64url")).payload;
      assert.equal(reported.assignment_hash, shown.cohort);
      isolationReady = true;
      cases.push({ name: "second-tenant-native-assignment", status: "passed" });
      const participant = (ctx, tenant, displayed) => ({ tenant, shown: displayed, post: async body => {
        const response = await ctx.request.post(fixture.site_origin + "/api/experiments/consumer", {
          headers: { Origin: fixture.site_origin, "Content-Type": "application/json" }, data: body, maxRedirects: 0, timeout: 30000,
        });
        return { status: response.status(), body: await response.json() };
      } });
      await checkExperimentIsolation(participant(context, fixture.tenant, evaluations.at(-1)), participant(secondContext, second.tenant, shown), name => cases.push({ name, status: "passed" }));
    } catch {
      let failed = false;
      for (const name of isolationCases) {
        if (cases.some(row => row.name === name)) continue;
        cases.push({ name, status: !isolationReady || failed ? "blocked" : "failed" }); failed = true;
      }
      reason = isolationReady ? "tenant-isolation-failed" : "second-native-tenant-fixture-unavailable";
    }
    status = cases.every(row => row.status === "passed") ? "passed" : "failed";
    if (status === "passed") reason = undefined; else process.exitCode = 1;
  } catch { status = fixture ? "failed" : "blocked"; process.exitCode = fixture ? 1 : 78; }
  finally {
    if (page && fixture) {
      // Withdraw only this disposable browser's consent, including its pending
      // outbox. Do not reset existing TEST accounts, flags or provider state.
      try {
        await page.goto(fixture.site_origin);
        const withdrawn = page.waitForResponse(response => response.url() === fixture.site_origin + "/api/experiments/consumer" &&
          response.request().method() === "POST" && response.request().postDataJSON()?.action === "consent");
        await page.getByRole("button", { name: "Turn off page experiments and delete pending events", exact: true }).click();
        const response = await withdrawn;
        assert.equal(response.ok(), true); assert.equal((await response.json()).consented, false);
      } catch { status = "failed"; reason = "private-consent-cleanup-failed"; process.exitCode = 1; }
    }
    if (secondContext && fixture) {
      try {
        const response = await secondContext.request.post(fixture.site_origin + "/api/experiments/consumer", {
          headers: { Origin: fixture.site_origin, "Content-Type": "application/json" },
          data: { action: "consent", tenant: fixture.isolation.tenant, allowed: false }, maxRedirects: 0, timeout: 30000,
        });
        assert.equal(response.status(), 200); assert.equal((await response.json()).consented, false);
      } catch { status = "failed"; reason = "second-consent-cleanup-failed"; process.exitCode = 1; }
    }
    await secondContext?.close();
    await context?.close(); await browser?.close();
    report(status, reason);
  }
}
