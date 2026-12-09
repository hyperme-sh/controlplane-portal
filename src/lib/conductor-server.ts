import { createHash } from "node:crypto";
import { parseRecipePreview } from "./conductor-preview";
import { parseRecipeValidation } from "./conductor-validation";
import { parseConductorModels } from "./conductor-models";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseEffectiveConfiguration } from "./conductor-effective";
import { readBoundedIdentityJson } from "./device-transfer/bounded-json";
import { getUserServiceBaseUrl } from "./service-urls";

const scopeSchema = z.object({ tenant_id: z.string().uuid(), organization_id: z.string().uuid() }).strict();
const inputSchema = z.union([
 scopeSchema.extend({ view: z.literal("preview"), recipe: z.string().max(65536), tier: z.enum(["cheap", "frontier"]), text: z.string().min(1).max(32768) }).strict(),
 scopeSchema.extend({ view: z.enum(["policy", "models"]).optional() }).strict(),
 scopeSchema.extend({ view: z.literal("validate"), recipe: z.string().max(65536) }).strict(),
]);
const bindingSchema = scopeSchema.extend({ subject: z.string().min(1).max(512), endpoint: z.string().url(), token_env: z.string().regex(/^PORTAL_CONDUCTOR_PROXY_TOKEN_[A-Z0-9_]{1,64}$/) }).strict();
type Session = { accountSubject?: string; accessToken?: string; authError?: string } | null;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const refuse = (status = 503) => reply({ error: "Assigned Conductor configuration is unavailable for this scope." }, status);
function https(value: string, root = false) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (root && url.pathname !== "/")) throw Error("Invalid service origin");
  return url;
}

/** Deployment assigns read authority explicitly; User verifies current membership. */
export async function conductorRead(request: Request, session: Session, fetcher: typeof fetch = fetch): Promise<Response> {
  if (!session?.accountSubject || !session.accessToken || session.authError) return refuse(401);
  if (process.env.PORTAL_CONDUCTOR_READ_ENABLED !== "true") return refuse();
  try {
    const site = https(process.env.AUTH_URL ?? "");
    if (request.method !== "POST") return refuse(405);
    if (request.headers.get("origin") !== site.origin) return refuse(403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return refuse(415);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const input = inputSchema.safeParse(await readBoundedIdentityJson(new Response(request.body), 131072, signal));
    if (!input.success) return refuse(400);
    const { tenant_id, organization_id } = input.data;
    const scope = { tenant_id, organization_id };
    const view = input.data.view ?? "policy";
    const recipe = input.data.view === "validate" || input.data.view === "preview" ? input.data.recipe : undefined;
    let previewBody: string | undefined;
    let recipeDigest: string | undefined;
    if (input.data.view === "preview") {
      if (process.env.PORTAL_CONDUCTOR_PREVIEW_ENABLED !== "true") return refuse();
      const proposed = JSON.parse(input.data.recipe);
      const encoded = JSON.stringify(proposed);
      recipeDigest = createHash("sha256").update(encoded).digest("hex");
      previewBody = JSON.stringify({ recipe: proposed, tier: input.data.tier, chat: { messages: [{ role: "user", content: input.data.text }] } });
      if (Buffer.byteLength(previewBody) > 65536) return refuse(400);
    }
    if (recipe !== undefined && new TextEncoder().encode(recipe).length > 65536) return refuse(400);
    const authorization = request.headers.get("authorization");
    if (!authorization || !/^Bearer [\x21-\x7e]{1,16377}$/.test(authorization)) return refuse(401);
    const raw = process.env.PORTAL_CONDUCTOR_READ_BINDINGS ?? "";
    if (raw.length > 65536) return refuse();
    const bindings = z.array(bindingSchema).max(64).parse(JSON.parse(raw));
    const matches = bindings.filter(row => row.subject === session.accountSubject && row.tenant_id === scope.tenant_id && row.organization_id === scope.organization_id);
    if (matches.length !== 1) return refuse(403);
    const binding = matches[0];
    const endpoint = https(binding.endpoint, true);
    const token = process.env[binding.token_env];
    if (!token || !/^[\x21-\x7e]{16,4096}$/.test(token)) return refuse();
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
    const response = await fetcher(new URL(view === "preview" ? "/v1/config/preview" : view === "validate" ? "/v1/config/validate" : view === "models" ? "/v1/config/models" : "/v1/config/policy", endpoint), {
      method: view === "validate" || view === "preview" ? "POST" : "GET", headers: { "X-Conductor-Token": token, Accept: "application/json", ...(view === "policy" ? { "X-Conductor-Policy-View": "conditional-alternatives.v1" } : {}), ...(view === "validate" || view === "preview" ? { "Content-Type": "application/json" } : {}) },
      ...(view === "preview" ? { body: previewBody } : view === "validate" ? { body: recipe } : {}), cache: "no-store", redirect: "error", signal,
    });
    if (view === "preview" && response.status === 422) {
      const text = JSON.stringify(await readBoundedIdentityJson(response, 4096, signal));
      const result = parseRecipeValidation(text);
      if (result.valid) return refuse();
      return reply(result);
    }
    if (!response.ok) { void response.body?.cancel().catch(() => {}); return refuse(); }
    const text = JSON.stringify(await readBoundedIdentityJson(response, 65536, signal));
    if (text.includes(JSON.stringify(token).slice(1, -1))) return refuse();
    if (input.data.view === "preview") {
      const result = parseRecipePreview(text);
      if (result.tier !== input.data.tier || result.recipe_sha256 !== recipeDigest) return refuse();
      return reply(result);
    }
    if (view === "validate") return reply(parseRecipeValidation(text));
    if (view === "models") return reply(parseConductorModels(text));
    const configuration = parseEffectiveConfiguration(text);
    if (configuration.schema !== "hypermesh.conductor.effective-policy.v1") return refuse();
    return reply(configuration);
  } catch { return refuse(); }
}
