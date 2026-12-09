import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseDraftResult } from "./conductor-drafts";
import { readBoundedIdentityJson } from "./device-transfer/bounded-json";
import { getUserServiceBaseUrl } from "./service-urls";

const scopeSchema = z.object({ tenant_id: z.string().uuid(), organization_id: z.string().uuid() }).strict();
const inputSchema = z.discriminatedUnion("action", [
 scopeSchema.extend({ action: z.literal("read") }).strict(),
 scopeSchema.extend({ action: z.literal("save"), expected_revision: z.string().uuid().nullable(), recipe: z.string().max(65536) }).strict(),
]);
const bindingSchema = scopeSchema.extend({ subject: z.string().min(1).max(512), endpoint: z.string().url(), token_env: z.string().regex(/^PORTAL_CONDUCTOR_DRAFT_TOKEN_[A-Z0-9_]{1,64}$/) }).strict();
type Session = { accountSubject?: string; accessToken?: string; authError?: string } | null;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const refuse = (status = 503) => reply({ outcome: "unavailable", error: "Assigned recipe storage is unavailable for this scope." }, status);
const uncertain = () => reply({ outcome: "unknown", error: "Save outcome is unknown. Read the saved draft before another save." }, 503);
function https(value: string, root = false) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (root && url.pathname !== "/")) throw Error("Invalid service origin");
  return url;
}

/** Draft grants are separate from read/reload grants and bound to one subject and scope. */
export async function conductorDraft(request: Request, session: Session, fetcher: typeof fetch = fetch): Promise<Response> {
  if (!session?.accountSubject || !session.accessToken || session.authError) return refuse(401);
  if (process.env.PORTAL_CONDUCTOR_DRAFT_ENABLED !== "true") return refuse();
  let attempted = false;
  try {
    const site = https(process.env.AUTH_URL ?? "");
    if (request.method !== "POST") return refuse(405);
    if (request.headers.get("origin") !== site.origin) return refuse(403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return refuse(415);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const input = inputSchema.safeParse(await readBoundedIdentityJson(new Response(request.body), 262144, signal));
    if (!input.success) return refuse(400);
    const scope = { tenant_id: input.data.tenant_id, organization_id: input.data.organization_id };
    if (input.data.action === "save" && Buffer.byteLength(input.data.recipe) > 65536) return refuse(400);
    const authorization = request.headers.get("authorization");
    if (!authorization || !/^Bearer [\x21-\x7e]{1,16377}$/.test(authorization)) return refuse(401);
    const raw = process.env.PORTAL_CONDUCTOR_DRAFT_BINDINGS ?? "";
    if (raw.length > 65536) return refuse();
    const bindings = z.array(bindingSchema).max(64).parse(JSON.parse(raw));
    const matches = bindings.filter(row => row.subject === session.accountSubject && row.tenant_id === scope.tenant_id && row.organization_id === scope.organization_id);
    if (matches.length !== 1) return refuse(403);
    const binding = matches[0];
    const endpoint = https(binding.endpoint, true);
    const token = process.env[binding.token_env];
    if (!token || !/^[\x21-\x7e]{32,4096}$/.test(token)) return refuse();
    const user = https(getUserServiceBaseUrl());
    const requestId = randomUUID();
    const authority = await fetcher(user.href.replace(/\/$/, "") + "/api/v1/authority/billing-context", {
      method: "POST", headers: { Authorization: authorization, "X-Tenant-ID": scope.tenant_id, "Content-Type": "application/json" },
      body: JSON.stringify({ version: 1, request_id: requestId, ...scope }), cache: "no-store", redirect: "error", signal,
    });
    if (!authority.ok) { void authority.body?.cancel().catch(() => {}); return refuse([401, 403, 404, 409].includes(authority.status) ? authority.status : 503); }
    const context = await readBoundedIdentityJson(authority, 8192, signal) as Record<string, unknown>;
    if (!context || context.version !== 1 || context.request_id !== requestId || context.tenant_id !== scope.tenant_id ||
        context.organization_id !== scope.organization_id || context.subject !== session.accountSubject) return refuse(403);
    const age = Date.now() - (typeof context.observed_at === "string" ? Date.parse(context.observed_at) : Number.NaN);
    if (!Number.isFinite(age) || age < -5000 || age > 30000) return refuse(403);
    signal.throwIfAborted();
    attempted = input.data.action === "save";
    const response = await fetcher(new URL("/v1/recipes/draft", endpoint), {
      method: "POST", headers: { "X-Conductor-Recipe-Token": token, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ ...input.data, subject: session.accountSubject }), cache: "no-store", redirect: "error", signal,
    });
    if (![200, 409, 422].includes(response.status)) { void response.body?.cancel().catch(() => {}); return attempted ? uncertain() : refuse(); }
    const text = JSON.stringify(await readBoundedIdentityJson(response, 524288, signal));
    if (text.includes(JSON.stringify(token).slice(1, -1))) return attempted ? uncertain() : refuse();
    const result = parseDraftResult(text);
    if ((response.status === 409 && result.outcome !== "conflict") || (response.status === 422 && result.outcome !== "rejected") ||
        (response.status === 200 && result.outcome !== (input.data.action === "save" ? "saved" : "loaded"))) return attempted ? uncertain() : refuse();
    return reply(result, response.status);
  } catch { return attempted ? uncertain() : refuse(); }
}
