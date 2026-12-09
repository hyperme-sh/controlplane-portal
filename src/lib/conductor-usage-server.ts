import { randomUUID } from "node:crypto";
import { z } from "zod";
import { taskUuid, parseTaskUsage } from "./conductor-usage";
import { readBoundedIdentityJson } from "./device-transfer/bounded-json";
import { getUserServiceBaseUrl } from "./service-urls";
const scope = z.object({ tenant_id: taskUuid, organization_id: taskUuid }).strict();
const inputSchema = scope.extend({ task_id: taskUuid }).strict();
const bindingSchema = scope.extend({ owner_id: taskUuid, endpoint: z.string().url(), token_env: z.string().regex(/^PORTAL_CONDUCTOR_USAGE_TOKEN_[A-Z0-9_]{1,64}$/) }).strict();
type Session = { accountSubject?: string; accessToken?: string; authError?: string } | null;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const refuse = (status = 503) => reply({ outcome: "unavailable" }, status);
function https(value: string, root = false) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (root && url.pathname !== "/")) throw Error("Invalid origin");
  return url;
}
export async function conductorUsage(request: Request, session: Session, fetcher: typeof fetch = fetch): Promise<Response> {
  if (!session?.accountSubject || !session.accessToken || session.authError) return refuse(401);
  if (process.env.PORTAL_CONDUCTOR_USAGE_ENABLED !== "true") return refuse();
  try {
    if (request.method !== "POST") return refuse(405);
    if (request.headers.get("origin") !== https(process.env.AUTH_URL ?? "").origin) return refuse(403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return refuse(415);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const parsed = inputSchema.safeParse(await readBoundedIdentityJson(new Response(request.body), 4096, signal));
    if (!parsed.success) return refuse(400);
    const { tenant_id, organization_id, task_id } = parsed.data;
    const authorization = request.headers.get("authorization");
    if (!authorization || !/^Bearer [\x21-\x7e]{1,16377}$/.test(authorization)) return refuse(401);
    const raw = process.env.PORTAL_CONDUCTOR_USAGE_BINDINGS ?? "";
    if (raw.length > 65536) return refuse();
    const bindings = z.array(bindingSchema).min(1).max(64).parse(JSON.parse(raw));
    const owners = new Set<string>(), tokens = new Set<string>();
    for (const binding of bindings) {
      https(binding.endpoint, true);
      const key = JSON.stringify([binding.tenant_id, binding.organization_id, binding.owner_id]);
      const token = process.env[binding.token_env] ?? "";
      if (owners.has(key) || tokens.has(token) || !/^[\x21-\x7e]{32,4096}$/.test(token)) return refuse();
      owners.add(key); tokens.add(token);
    }
    const requestId = randomUUID();
    const authority = await fetcher(https(getUserServiceBaseUrl()).href.replace(/\/$/, "") + "/api/v1/authority/billing-context", {
      method: "POST", headers: { Authorization: authorization, "X-Tenant-ID": tenant_id, "Content-Type": "application/json" },
      body: JSON.stringify({ version: 1, request_id: requestId, tenant_id, organization_id }), cache: "no-store", redirect: "error", signal,
    });
    if (!authority.ok) { void authority.body?.cancel().catch(() => {}); return refuse(403); }
    const context = await readBoundedIdentityJson(authority, 8192, signal) as Record<string, unknown>;
    if (!context || context.version !== 1 || context.request_id !== requestId || context.tenant_id !== tenant_id ||
        context.organization_id !== organization_id || context.subject !== session.accountSubject || !taskUuid.safeParse(context.user_id).success) return refuse(403);
    const age = Date.now() - (typeof context.observed_at === "string" ? Date.parse(context.observed_at) : Number.NaN);
    if (!Number.isFinite(age) || age < -5000 || age > 30000) return refuse(403);
    const binding = bindings.find(row => row.tenant_id === tenant_id && row.organization_id === organization_id && row.owner_id === context.user_id);
    if (!binding) return refuse(403);
    signal.throwIfAborted();
    const response = await fetcher(new URL("/v1/tasks/usage", binding.endpoint), {
      method: "POST", headers: { "X-Conductor-Task-Usage-Token": process.env[binding.token_env]!, "Content-Type": "application/json" },
      body: JSON.stringify({ tenant_id, organization_id, owner_id: context.user_id, task_id }), cache: "no-store", redirect: "error", signal,
    });
    if (!response.ok) { void response.body?.cancel().catch(() => {}); return refuse(); }
    return reply(parseTaskUsage(await readBoundedIdentityJson(response, 4096, signal)));
  } catch { return refuse(); }
}
