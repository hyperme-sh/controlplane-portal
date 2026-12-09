import { parseAccountingJson } from "./accounting-json";
import { randomUUID } from "node:crypto";
import { accountingRequestSchema, decodeAccounting } from "./accounting-contract";
import { usesInternalQuota } from "./public-runtime-config";
import { getUserServiceBaseUrl } from "./service-urls";

type Session = { accountSubject?: string; accessToken?: string; authError?: string } | null;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const refused = (status = 503) => reply({ error: "Accounting is unavailable for this scope" }, status);

function hostedTransport() {
  const endpoint = new URL(process.env.PORTAL_ACCOUNTING_URL ?? "");
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error("Invalid accounting transport");
  const token = process.env.PORTAL_ACCOUNTING_TOKEN;
  if (!token || !/^[\x21-\x7e]+$/.test(token)) throw new Error("Invalid accounting transport");
  const authorityMode = process.env.PORTAL_ACCOUNTING_AUTHORITY;
  if (authorityMode !== undefined && authorityMode !== "payment-user") throw new Error("Invalid accounting transport");
  const paymentUserAuthority = authorityMode === "payment-user";
  if (paymentUserAuthority && (endpoint.pathname !== "/" || endpoint.port ||
      !/^pano-payment-prod\.internal\.[a-z0-9-]+\.eastus2\.azurecontainerapps\.io$/.test(endpoint.hostname) ||
      !/^[\x21-\x7e]{32,4096}$/.test(token))) throw new Error("Invalid accounting transport");
  return { endpoint, token, paymentUserAuthority };
}

/** User checks the caller on every read. */
export async function accountingRead(request: Request, session: Session, fetcher: typeof fetch = fetch) {
  if (!session?.accountSubject || !session.accessToken || session.authError) return refused(401);
  const internal = usesInternalQuota();
  if (!internal && process.env.PORTAL_ACCOUNTING_ENABLED !== "true") return refused(503);
  try {
    const input = accountingRequestSchema.safeParse(await request.json());
    if (!input.success) return refused(400);
    const body = input.data;
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length > 16384) return refused(401);
    const hosted = internal ? null : hostedTransport();
    const plane = internal ? new URL(process.env.PORTAL_INTERNAL_PLANE_URL ?? "") : null;
    if (plane && (plane.protocol !== "https:" || plane.username || plane.password ||
        plane.pathname !== "/" || plane.search || plane.hash)) return refused();
    const userOrigin = new URL(getUserServiceBaseUrl());
    if (userOrigin.protocol !== "https:" || userOrigin.username || userOrigin.password || userOrigin.search || userOrigin.hash) return refused();
    const requestId = randomUUID();
    const authority = await fetcher(userOrigin.href.replace(/\/$/, "") + "/api/v1/authority/billing-context", {
      method: "POST", headers: { Authorization: authorization, "X-Tenant-ID": body.tenant_id, "Content-Type": "application/json" },
      body: JSON.stringify({version: 1, request_id: requestId, tenant_id: body.tenant_id, organization_id: body.organization_id}),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!authority.ok) return refused([401,403,404,409].includes(authority.status) ? authority.status : 503);
    const context = await authority.json();
    if (context.version !== 1 || context.request_id !== requestId || context.tenant_id !== body.tenant_id ||
        context.organization_id !== body.organization_id || context.subject !== session.accountSubject) return refused(403);
    const observed = typeof context.observed_at === "string" ? Date.parse(context.observed_at) : Number.NaN;
    const age = Date.now() - observed;
    if (!Number.isFinite(age) || age < -5000 || age > 30000) return refused(403);
    const scope = { tenant_id: body.tenant_id, subject_id: "org:" + body.organization_id };
    if (plane) {
      if (body.operation === "balance" && body.unit !== "milliseconds") return refused(400);
      const path = `/api/v1/hypermesh/accounting/organizations/${body.organization_id}/${body.operation}`;
      const target = new URL(path, plane);
      if (body.operation === "balance") target.searchParams.set("unit", "milliseconds");
      const quota = await fetcher(target, {
        headers: { Authorization: authorization, "X-Tenant-ID": body.tenant_id },
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
      });
      if (!quota.ok) return refused([401, 403, 404, 409].includes(quota.status) ? quota.status : 503);
      const result = decodeAccounting(body.operation, parseAccountingJson(await quota.text()), scope, body);
      if ("checkout" in result) {
        result.checkout = false;
        delete result.hosted_module;
      }
      return reply(result);
    }
    if (!hosted) return refused();
    const { endpoint, token, paymentUserAuthority } = hosted;
    const accountingHeaders = new Headers({
      Authorization: paymentUserAuthority ? authorization : "Bearer " + token,
      "Content-Type": "application/json",
    });
    if (paymentUserAuthority) accountingHeaders.set("X-Portal-Accounting-Token", token);
    const response = await fetcher(endpoint.href.replace(/\/$/, "") + "/api/v1/accounting/" + body.operation, {
      method: "POST", headers: accountingHeaders,
      body: JSON.stringify({ scope, ...(body.unit ? {unit: body.unit} : {}) }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return refused([401,403,404,410,501].includes(response.status) ? response.status : 503);
    const result = decodeAccounting(body.operation, parseAccountingJson(await response.text()), scope, body);
    if ("checkout" in result) {
      // Ignore any module supplied by upstream; deployment configuration owns it.
      delete result.hosted_module;
      if (result.checkout && process.env.PORTAL_HOSTED_ACCOUNTING_MODULE_URL) {
        const hostedModule = new URL(process.env.PORTAL_HOSTED_ACCOUNTING_MODULE_URL);
        if (hostedModule.protocol !== "https:" || hostedModule.username || hostedModule.password || hostedModule.hash) return refused();
        result.hosted_module = hostedModule.href;
      }
    }
    return reply(result);
  } catch { return refused(); }
}
