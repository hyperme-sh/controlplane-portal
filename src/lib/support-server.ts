import { portalSecret } from "./portal-secret";
import { z } from "zod";
import { getUserServiceBaseUrl } from "./service-urls";
import { supportDetail, supportList, supportRequest, type SupportCaseSummary, type SupportRequest } from "./support-contract";

type Session = {
  accountSubject?: string;
  accessToken?: string;
  accessTokenExpiresAt?: number;
  authError?: string;
  expires?: string;
} | null;

// A twenty-message Odoo page can contain 10,000 code points per message.
const ownerResponseBytes = 3 * 1024 * 1024;

const authorityContexts = z.object({
  tenants: z.array(z.object({ id: z.string(), network_admin: z.boolean() })).max(500),
});

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function refused(status = 503, error = "Support is temporarily unavailable.") {
  return reply({ error }, status);
}

function httpsOrigin(value: string | undefined) {
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/")
    throw new Error("Support requires a configured HTTPS origin");
  return url.origin;
}

async function boundedJson(stream: ReadableStream<Uint8Array> | null, limit: number): Promise<unknown> {
  if (!stream) throw new Error("No JSON body");
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let expired = false;
  const timeout = setTimeout(() => {
    expired = true;
    void reader.cancel().catch(() => {});
  }, 5_000);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (expired) throw new Error("Support JSON read timed out");
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("Support JSON exceeds its size limit");
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } finally {
    clearTimeout(timeout);
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function sessionCurrent(session: Session): session is NonNullable<Session> & { accountSubject: string; accessToken: string } {
  return !!session && !session.authError &&
    typeof session.accountSubject === "string" && /^[\x21-\x7e]{1,512}$/.test(session.accountSubject) &&
    !session.accountSubject.startsWith("apikey:") &&
    typeof session.accessToken === "string" && session.accessToken.length <= 16_384 &&
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(session.accessToken) &&
    typeof session.accessTokenExpiresAt === "number" && Number.isFinite(session.accessTokenExpiresAt) &&
    session.accessTokenExpiresAt > Date.now() && Date.parse(session.expires ?? "") > Date.now();
}

function accessClaims(accessToken: string): { sub?: unknown; email_verified?: unknown; email?: unknown } {
  const result: unknown = JSON.parse(Buffer.from(accessToken.split(".")[1]!, "base64url").toString("utf8"));
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("Invalid support session");
  const claims = result as Record<string, unknown>;
  return { sub: claims.sub, email_verified: claims.email_verified, email: claims.email };
}

function exposeCase<T extends SupportCaseSummary>(item: T, view: SupportRequest["view"]): T {
  return view === "operator" ? item : { ...item, assignee_subject: null, source_reference: null };
}

function ownerRequest(input: SupportRequest, origin: string) {
  const base = "/v1/support/cases";
  const selected = "id" in input ? `${base}/${input.id}` : base;
  switch (input.operation) {
    case "list": {
      const url = new URL(base, origin);
      if (input.cursor) url.searchParams.set("cursor", input.cursor);
      return { url: url.href, method: "GET" };
    }
    case "read": {
      const url = new URL(selected, origin);
      if (input.before) url.searchParams.set("before", input.before);
      return { url: url.href, method: "GET" };
    }
    case "create":
      return { url: origin + base, method: "POST", body: { subject: input.subject, body: input.body } };
    case "reply":
      return { url: `${origin}${selected}/replies`, method: "POST", body: { body: input.body } };
    case "action":
      return { url: `${origin}${selected}/actions`, method: "POST", body: { action: input.action } };
  }
}

const messages: Record<number, string> = {
  400: "Check the support case fields and try again.",
  401: "Sign in again to use Support.",
  403: "You do not have access to this support view.",
  404: "This support case was not found.",
  409: "The case changed or this request conflicts with an earlier one. Refresh the case before trying again.",
  415: "The support request must be JSON.",
  422: "The support case could not be updated.",
  429: "Support is receiving too many requests. Try again shortly.",
};

export async function supportRequestHandler(request: Request, session: Session, fetcher: typeof fetch = fetch) {
  if (!sessionCurrent(session)) return refused(401, messages[401]);
  let claims: ReturnType<typeof accessClaims>;
  try {
    claims = accessClaims(session.accessToken);
    if (claims.sub !== session.accountSubject) return refused(401, messages[401]);
  } catch { return refused(401, messages[401]); }
  try {
    if (request.headers.get("Origin") !== httpsOrigin(process.env.AUTH_URL)) return refused(403, messages[403]);
    if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return refused(415, messages[415]);
  } catch { return refused(); }

  let input: SupportRequest;
  try {
    input = supportRequest.parse(await boundedJson(request.body, 24_576));
  } catch { return refused(400, messages[400]); }

  if ((input.operation === "create" && input.view !== "customer") ||
      (input.operation === "action" && input.action !== "reopen" && input.view !== "operator"))
    return refused(403, messages[403]);

  try {
    const origin = httpsOrigin(process.env.SUPPORT_API_URL);
    const token = portalSecret("portal_support");
    if (!token || !/^[\x21-\x7e]{1,4096}$/.test(token)) return refused();
    const user = httpsOrigin(getUserServiceBaseUrl());
    const policy = { cache: "no-store", redirect: "error", credentials: "omit" } as const;
    const authority = await fetcher(user + "/api/v1/authority/contexts", {
      ...policy,
      headers: { Authorization: `Bearer ${session.accessToken}` },
      signal: AbortSignal.timeout(5_000),
    });
    if (!authority.ok) {
      void authority.body?.cancel().catch(() => {});
      return [401, 403].includes(authority.status) ? refused(authority.status, messages[authority.status]) : refused();
    }
    const contexts = authorityContexts.parse(await boundedJson(authority.body, 131_072));
    const matches = contexts.tenants.filter(item => item.id === input.tenant_id);
    if (!sessionCurrent(session)) return refused(401, messages[401]);
    const context = matches.length === 1 ? matches[0] : undefined;
    if (!context || (input.view === "operator" && !context.network_admin)) return refused(403, messages[403]);

    const target = ownerRequest(input, origin);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "X-Support-Workspace": input.tenant_id,
      "X-Support-Subject": session.accountSubject,
      "X-Support-Role": input.view,
    };
    if ("request_id" in input) {
      headers["Idempotency-Key"] = input.request_id;
      headers["Content-Type"] = "application/json";
    }
    if (input.operation === "create" && input.email_updates) {
      // User has independently verified the exact native token carrying these claims.
      const email = z.email().max(254).safeParse(claims.email);
      if (claims.email_verified !== true || !email.success)
        return refused(422, "Your sign-in provider has not verified an email address. Open the case without email updates.");
      headers["X-Support-Verified-Email"] = email.data;
    }
    const upstream = await fetcher(target.url, {
      ...policy, method: target.method, headers,
      body: target.body === undefined ? undefined : JSON.stringify(target.body),
      signal: AbortSignal.timeout(8_000),
    });
    if (!upstream.ok) {
      void upstream.body?.cancel().catch(() => {});
      return Object.hasOwn(messages, upstream.status) ? refused(upstream.status, messages[upstream.status]) : refused();
    }
    const result = await boundedJson(upstream.body, ownerResponseBytes);
    if (!sessionCurrent(session)) return refused(401, messages[401]);
    if (input.operation === "list") {
      const list = supportList.parse(result);
      return reply({ ...list, cases: list.cases.map(item => exposeCase(item, input.view)), can_manage: context.network_admin });
    }
    const detail = supportDetail.parse(result);
    if ("id" in input && detail.case.id !== input.id) return refused();
    return reply({ case: exposeCase(detail.case, input.view) }, input.operation === "create" ? 201 : 200);
  } catch { return refused(); }
}
