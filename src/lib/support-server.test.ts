import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./portal-secret", () => ({ portalSecret: (_: string, env = process.env) => env.SUPPORT_API_TOKEN }));
import { supportRequestHandler } from "./support-server";

const portal = "https://portal.support.test";
const user = "https://user.support.test";
const owner = "https://cases.support.test";
const tenant = "a0b70e4f-2565-4c83-a72c-c3f46bd0a774";
const other = "3ac4e50f-12b2-486f-916b-41181f7645aa";
const subject = "support-person";
const idempotency = "8ba430b6-3ffd-467c-87a0-5b2531e356ad";
const summary = {
  id: "case-1", subject: "Rental help", status: "open", updated_at: "2026-11-25T19:00:00Z",
  assignee_subject: "operator-private", source_reference: "odoo:41", delivery_status: "failed",
  version: "11", provider_model: "private data",
};

function session(claims: object = {}) {
  const payload = Buffer.from(JSON.stringify({ sub: subject, email: "reader@example.test", email_verified: true, ...claims })).toString("base64url");
  return {
    accountSubject: subject, accessToken: `header.${payload}.signature`,
    accessTokenExpiresAt: Date.now() + 60_000, expires: new Date(Date.now() + 60_000).toISOString(),
  };
}

function request(body: object, origin = portal) {
  return new Request(portal + "/api/support", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "X-Support-Subject": "forged" },
    body: JSON.stringify({ tenant_id: tenant, view: "customer", ...body }),
  });
}

function authority(networkAdmin = false) {
  return Response.json({ tenants: [{ id: tenant, network_admin: networkAdmin }, { id: other, network_admin: true }] });
}

beforeEach(() => {
  vi.stubEnv("AUTH_URL", portal);
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", user);
  vi.stubEnv("SUPPORT_API_URL", owner);
  vi.stubEnv("SUPPORT_API_TOKEN", "private-portal-credential");
});
afterEach(() => vi.unstubAllEnvs());

describe("Portal Support contract", () => {
  it("uses the current User authority and forwards only authenticated context to the owner", async () => {
    const verified = session();
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(authority(true))
      .mockResolvedValueOnce(Response.json({ cases: [summary], next_cursor: null, private_data: "opaque" }));
    const result = await supportRequestHandler(request({ operation: "list" }), verified, upstream);
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    const payload = await result.json();
    expect(payload.can_manage).toBe(true);
    expect(payload.cases[0]).toMatchObject({ id: "case-1", assignee_subject: null, source_reference: null });
    expect(payload.private_data).toBeUndefined();
    expect(payload.cases[0].provider_model).toBeUndefined();
    const [[authorityUrl, authorityOptions], [ownerUrl, ownerOptions]] = upstream.mock.calls;
    expect(authorityUrl).toBe(user + "/api/v1/authority/contexts");
    expect(new Headers(authorityOptions?.headers).get("Authorization")).toBe("Bearer " + verified.accessToken);
    expect(ownerUrl).toBe(owner + "/v1/support/cases");
    const ownerHeaders = new Headers(ownerOptions?.headers);
    expect(ownerHeaders.get("Authorization")).toBe("Bearer private-portal-credential");
    expect(ownerHeaders.get("X-Support-Workspace")).toBe(tenant);
    expect(ownerHeaders.get("X-Support-Subject")).toBe(subject);
    expect(ownerHeaders.get("X-Support-Role")).toBe("customer");
    expect(ownerOptions?.redirect).toBe("error");
  });

  it("validates the origin, session, and fields before contacting any owner", async () => {
    const upstream = vi.fn<typeof fetch>();
    const list = { operation: "list" };
    expect((await supportRequestHandler(request(list), null, upstream)).status).toBe(401);
    expect((await supportRequestHandler(request(list), session({ sub: other }), upstream)).status).toBe(401);
    expect((await supportRequestHandler(request(list, "https://elsewhere.test"), session(), upstream)).status).toBe(403);
    expect((await supportRequestHandler(request({ ...list, subject: "forged" }), session(), upstream)).status).toBe(400);
    expect((await supportRequestHandler(request({ operation: "action", action: "resolve", id: "case-1", request_id: idempotency }), session(), upstream)).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("denies another workspace and a customer requesting operator actions", async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(authority()).mockResolvedValueOnce(authority());
    const differentWorkspace = request({ operation: "list", tenant_id: "268d249f-1d76-4e15-a661-ec4447626b3a" });
    expect((await supportRequestHandler(differentWorkspace, session(), upstream)).status).toBe(403);
    const operator = request({ operation: "action", action: "assign", id: "case-1", view: "operator", request_id: idempotency });
    expect((await supportRequestHandler(operator, session(), upstream)).status).toBe(403);
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(upstream.mock.calls.every(([url]) => url === user + "/api/v1/authority/contexts")).toBe(true);
  });

  it("forwards opt-in, verified email and idempotency on case creation", async () => {
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(authority())
      .mockResolvedValueOnce(Response.json({ case: { ...summary, messages: [] } }, { status: 201 }))
      .mockResolvedValueOnce(authority());
    const form = {
      operation: "create", request_id: idempotency, subject: "Rental help", body: "My instance is unavailable.", email_updates: true,
    };
    const result = await supportRequestHandler(request(form), session(), upstream);
    expect(result.status).toBe(201);
    const [url, options] = upstream.mock.calls[1];
    const headers = new Headers(options?.headers);
    expect(url).toBe(owner + "/v1/support/cases");
    expect(headers.get("Idempotency-Key")).toBe(idempotency);
    expect(headers.get("X-Support-Verified-Email")).toBe("reader@example.test");
    expect(JSON.parse(String(options?.body))).toEqual({ subject: "Rental help", body: "My instance is unavailable." });
    expect((await supportRequestHandler(request(form), session({ email_verified: false }), upstream)).status).toBe(422);
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it("keeps provider errors private and checks authorization on every operator action", async () => {
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(authority(true))
      .mockResolvedValueOnce(Response.json({ error: "internal mailbox reference" }, { status: 500 }))
      .mockResolvedValueOnce(authority(false));
    const form = { operation: "action", action: "resolve", request_id: idempotency, id: "case-1", view: "operator" };
    const result = await supportRequestHandler(request(form), session(), upstream);
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("internal mailbox reference");
    expect(upstream.mock.calls[1][0]).toBe(owner + "/v1/support/cases/case-1/actions");
    expect((await supportRequestHandler(request(form), session(), upstream)).status).toBe(403);
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it("propagates a scoped case miss and refuses a provider response for a different case", async () => {
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(authority())
      .mockResolvedValueOnce(Response.json({ note: "Case belongs to another customer" }, { status: 404 }))
      .mockResolvedValueOnce(authority())
      .mockResolvedValueOnce(Response.json({ case: { ...summary, id: "case-2", messages: [] } }));
    const form = { operation: "read", id: "case-1" };
    const denied = await supportRequestHandler(request(form), session(), upstream);
    expect(denied.status).toBe(404);
    expect(await denied.text()).not.toContain("another customer");
    expect((await supportRequestHandler(request(form), session(), upstream)).status).toBe(503);
  });
});

it("passes only a validated history cursor into a scoped case read", async () => {
  const upstream = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(authority())
    .mockResolvedValueOnce(Response.json({ case: {
      ...summary, messages: [], older_messages_cursor: "next_message",
    } }));
  const operation = { operation: "read", id: "case-1" };
  expect((await supportRequestHandler(request({ ...operation, before: "../other" }), session(), upstream)).status).toBe(400);

  const response = await supportRequestHandler(request({ ...operation, before: "older_message" }), session(), upstream);
  expect(response.status).toBe(200);
  expect(upstream.mock.calls[1][0]).toBe(owner + "/v1/support/cases/case-1?before=older_message");
  expect((await response.json()).case.older_messages_cursor).toBe("next_message");
});

it("reads a full page of escaped inbound mail at Odoo's limits without extending Portal form limits", async () => {
  const longSubject = "🔧".repeat(200);
  const longMessage = "🧰".repeat(10_000);
  const stored = {
    case: {
      ...summary,
      subject: longSubject,
      messages: Array.from({ length: 20 }, (_, index) => ({
        id: `message-${index}`, actor: "customer", body: longMessage, created_at: summary.updated_at,
      })),
    },
  };
  // Convert each UTF-16 surrogate half the same way a JSON ASCII encoder does.
  const raw = JSON.stringify(stored).replace(/[^\x00-\x7f]/g, char =>
    "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"));
  expect(Buffer.byteLength(raw)).toBeGreaterThan(2_097_152);
  const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(authority()).mockResolvedValueOnce(new Response(raw));
  const read = await supportRequestHandler(request({ operation: "read", id: "case-1" }), session(), upstream);
  expect(read.status).toBe(200);
  const detail = (await read.json()).case;
  expect(detail.subject).toBe(longSubject);
  expect(detail.messages).toHaveLength(20);
  expect(detail.messages[19].body.length).toBe(longMessage.length);

  const create = { operation: "create", request_id: idempotency, subject: "Rental help", body: "Please help.", email_updates: false };
  expect((await supportRequestHandler(request({ ...create, subject: "x".repeat(161) }), session(), upstream)).status).toBe(400);
  expect((await supportRequestHandler(request({ ...create, body: "x".repeat(4_001) }), session(), upstream)).status).toBe(400);
  expect(upstream).toHaveBeenCalledTimes(2);
});
