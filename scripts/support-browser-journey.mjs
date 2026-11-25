// A CI caller signs each participant in through the native provider on a fresh
// browser context. This owner step observes the deployed Portal, not login setup.
const portal = "https://portal.test.hyperme.sh";
const help = portal + "/dashboard/help";
const api = portal + "/api/support";
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const caseIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const timeout = 30_000;
const subjectOf = name => typeof name === "string" && /^[\x21-\x7e]{1,512}$/.test(name) && !name.startsWith("apikey:");

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function isOperation(response, operation, view) {
  if (response.url() !== api || response.request().method() !== "POST") return false;
  const request = response.request().postDataJSON();
  return request?.operation === operation && request?.view === view;
}

async function outcome(page, operation, view, action) {
  const [response] = await Promise.all([
    page.waitForResponse(response => isOperation(response, operation, view), { timeout }),
    action(),
  ]);
  return response;
}

async function verifyParticipant(participant) {
  const session = await participant.page.request.get(portal + "/api/auth/session", {
    maxRedirects: 0, timeout,
  });
  requireValue(session.status() === 200, "Native Portal session unavailable");
  requireValue((await session.json()).accountSubject === participant.subject, "Declared Portal identity unavailable");
}

async function openHelp(page, tenant) {
  const response = await outcome(page, "list", "customer", () => page.goto(help));
  requireValue(response.status() === 200, "Native Portal Help unavailable");
  requireValue(response.request().postDataJSON().tenant_id === tenant, "Declared support workspace unavailable");
  await page.getByRole("heading", { name: "My support cases", exact: true }).waitFor({ timeout });
}

async function probe(page, data, status) {
  const response = await page.request.post(api, {
    headers: { Origin: portal }, data, maxRedirects: 0, timeout,
  });
  requireValue(response.status() === status, "Portal support authority did not match the fixture");
}

const detail = page => page.getByRole("article", { name: "Support case detail" });

async function readCase(page, label, expectedId, view) {
  const response = await outcome(page, "read", view, () =>
    page.getByRole("button", { name: new RegExp(`^${label} ·? ?(Open|Resolved)`) }).click());
  requireValue(response.status() === 200, "Visible support case could not be read");
  const result = (await response.json()).case;
  requireValue(result?.id === expectedId, "Visible support case did not match its creation");
  await detail(page).getByRole("heading", { name: label, exact: true }).waitFor({ timeout });
  return result;
}

async function caseAction(page, button, view, id, status) {
  const response = await outcome(page, "action", view, () => detail(page).getByRole("button", { name: button, exact: true }).click());
  requireValue(response.status() === 200, "Support case action failed");
  const result = (await response.json()).case;
  requireValue(result?.id === id && result.status === status, "Support case action result did not match");
  return result;
}

async function refreshCases(page, view) {
  const response = await outcome(page, "list", view, () =>
    page.getByRole("button", { name: "Refresh cases", exact: true }).click());
  requireValue(response.status() === 200, "Support cases could not be refreshed");
}

/**
 * Infra supplies native sign-ins in a declared TEST tenant and owns the
 * fixture cleanup and normal provider logout. The optional mail callback uses
 * only the project-controlled owner transport on the newly created case. It
 * returns the synthetic inbound reply text after observing outbound delivery.
 */
export async function qualifyPortalSupport({ tenant, foreignTenant, customer, operator, peer, exerciseMail }) {
  requireValue(process.env.GITHUB_ACTIONS === "true", "Portal support qualification runs in CI");
  const actors = peer === undefined ? [customer, operator] : [customer, operator, peer];
  requireValue(typeof tenant === "string" && uuid.test(tenant) &&
    typeof foreignTenant === "string" && uuid.test(foreignTenant) && tenant !== foreignTenant &&
    actors.every(actor => actor?.page && subjectOf(actor.subject)) &&
    new Set(actors.map(actor => actor.subject)).size === actors.length &&
    new Set(actors.map(actor => actor.page.context())).size === actors.length, "Declared native support fixtures required");
  if (exerciseMail !== undefined) requireValue(typeof exerciseMail === "function", "Declared mail fixture unavailable");

  await Promise.all(actors.map(verifyParticipant));
  const customerPage = customer.page;
  const operatorPage = operator.page;
  await openHelp(customerPage, tenant);

  const label = "TEST support " + globalThis.crypto.randomUUID();
  const initial = "Synthetic Portal support case for CI.";
  await customerPage.getByText("Open a support case", { exact: true }).click();
  await customerPage.getByLabel("Subject", { exact: true }).fill(label);
  await customerPage.getByLabel("What can we help with?", { exact: true }).fill(initial);
  if (exerciseMail) await customerPage.getByLabel("Send updates to my verified sign-in email", { exact: true }).check();
  const creation = await outcome(customerPage, "create", "customer", () =>
    customerPage.getByRole("button", { name: "Open case", exact: true }).click());
  requireValue(creation.status() === 201, "Customer support case could not be opened");
  const created = (await creation.json()).case;
  requireValue(caseIdPattern.test(created?.id ?? "") && created?.subject === label, "Customer support case did not match");
  const id = created.id;
  await detail(customerPage).getByText(initial, { exact: true }).waitFor({ timeout });

  if (peer) {
    await openHelp(peer.page, tenant);
    await probe(peer.page, { tenant_id: tenant, view: "customer", operation: "read", id }, 404);
  }
  await probe(customerPage, { tenant_id: foreignTenant, view: "customer", operation: "list" }, 403);
  await probe(customerPage, { tenant_id: tenant, view: "operator", operation: "list" }, 403);

  await openHelp(operatorPage, tenant);
  const queue = await outcome(operatorPage, "list", "operator", () =>
    operatorPage.getByRole("button", { name: "Operator queue", exact: true }).click());
  requireValue(queue.status() === 200, "Authorized operator queue unavailable");
  await readCase(operatorPage, label, id, "operator");
  const assigned = await caseAction(operatorPage, "Assign to me", "operator", id, "open");
  requireValue(assigned.assignee_subject === operator.subject, "Support case handler did not match the operator");

  const reply = "Synthetic operator reply from CI.";
  await detail(operatorPage).getByLabel("Reply", { exact: true }).fill(reply);
  const response = await outcome(operatorPage, "reply", "operator", () =>
    detail(operatorPage).getByRole("button", { name: "Send reply", exact: true }).click());
  requireValue(response.status() === 200 && (await response.json()).case?.id === id, "Operator reply did not reach the support case");
  let email = "blocked";
  if (exerciseMail) {
    const inbound = await exerciseMail({ caseId: id, label, outboundBody: reply });
    requireValue(typeof inbound === "string" && inbound.length > 0 && inbound.length <= 4_000, "Bound inbound mail fixture unavailable");
    await refreshCases(operatorPage, "operator");
    const observed = await readCase(operatorPage, label, id, "operator");
    requireValue(observed.delivery_status === "sent" &&
      observed.messages?.some(message => message.actor === "customer" && message.body === inbound), "Mail did not return to the same support case");
    email = "passed";
  }

  await caseAction(operatorPage, "Resolve case", "operator", id, "resolved");
  await refreshCases(customerPage, "customer");
  await readCase(customerPage, label, id, "customer");
  await detail(customerPage).getByText(reply, { exact: true }).waitFor({ timeout });
  await caseAction(customerPage, "Reopen case", "customer", id, "open");
  await refreshCases(operatorPage, "operator");
  await readCase(operatorPage, label, id, "operator");
  await caseAction(operatorPage, "Resolve case", "operator", id, "resolved");
  return {
    version: 1,
    native_support_cases: "passed",
    peer_case_refusal: peer ? "passed" : "blocked",
    email_round_trip: email,
  };
}
