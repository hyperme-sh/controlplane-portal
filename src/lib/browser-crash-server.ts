import { createHash, randomUUID } from "node:crypto";
import { browserCrashInput, browserCrashConsent, CRASH_NOTICE, CRASH_PURPOSE } from "./browser-crash-contract";

type Session = { accountSubject?: string; accessToken?: string; authError?: string } | null;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const refuse = (status = 503) => reply({ error: "Crash reporting unavailable. No successful send is confirmed." }, status);
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const uuid = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value) && value !== "00000000-0000-0000-0000-000000000000";
function origin(value: string | undefined) {
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw Error();
  return url;
}
async function json(body: ReadableStream<Uint8Array> | null, limit: number): Promise<unknown> {
  if (!body) throw Error();
  const reader = body.getReader(); const parts: Uint8Array[] = []; let size = 0, expired = false;
  const timer = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}); }, 3000);
  try {
    for (;;) { const { done, value } = await reader.read(); if (expired) throw Error(); if (done) break;
      size += value.length; if (size > limit) throw Error(); parts.push(value); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } finally { clearTimeout(timer); void reader.cancel().catch(() => {}); reader.releaseLock(); }
}
export async function browserCrashRequest(request: Request, session: Session, fetcher: typeof fetch = fetch): Promise<Response> {
  if (!session?.accountSubject || !session.accessToken || session.authError) return refuse(401);
  if (process.env.PORTAL_BROWSER_CRASH_ENABLED !== "true") return refuse();
  try {
    const site = origin(process.env.AUTH_URL), plane = origin(process.env.PORTAL_CRASH_PLANE_ORIGIN), broker = origin(process.env.PORTAL_CRASH_BROKER_ORIGIN);
    if (request.headers.get("origin") !== site.origin) return refuse(403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return refuse(415);
    const input = browserCrashInput.parse(await json(request.body, 2048));
    const token = session.accessToken;
    if (token.length > 16384) return refuse(401);
    // Auth.js obtained this token from its authenticated issuer exchange. Browser
    // body/header claims are never the authority. The selected tenant is a cross-check.
    const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
    const tenant = claims["https://spanopticon.dev/tenant_id"] ?? claims.tenant_id;
    const device = process.env.PORTAL_CRASH_DEVICE_ID, machine = process.env.PORTAL_CRASH_MACHINE_TOKEN;
    if (!uuid(tenant) || !uuid(session.accountSubject) || claims.sub !== session.accountSubject ||
      claims.iss !== process.env.AUTH_KEYCLOAK_ISSUER || typeof claims.iss !== "string" || !claims.iss ||
      !Number.isSafeInteger(claims.exp) || claims.exp * 1000 <= Date.now() || request.headers.get("x-tenant-id") !== tenant) return refuse(403);
    if (!uuid(device) || !machine || !/^hm_msi_[A-Za-z0-9_.-]+$/.test(machine) || machine.length > 8192) return refuse();
    const sessionHash = hash(token), scope = hash(JSON.stringify([claims.iss, tenant, claims.sub, device, sessionHash]));
    if (input.action !== "read" && input.scope !== scope) return refuse(409);
    const command = input.action === "read" ? { action: "consent-read" } : input.action === "consent"
      ? { action: "consent-write", enabled: input.enabled, expected_revision: input.expected_revision, notice: CRASH_NOTICE, purpose: CRASH_PURPOSE }
      : { action: "report", consent_revision: input.consent_revision, event_id: randomUUID().replaceAll("-", ""), captured_at: new Date().toISOString(), kind: input.kind };
    const bytes = JSON.stringify(command);
    if (request.signal.aborted) return refuse();
    const granted = await fetcher(new URL("/api/v1/hypermesh/agent/crashes/browser-grant", plane), {
      method: "POST", headers: { Authorization: `Bearer ${machine}`, "Content-Type": "application/json", "X-Tenant-ID": tenant },
      body: JSON.stringify({ version: 1, device_id: device, request_id: randomUUID(), subject: claims.sub, issuer: claims.iss,
        session_sha256: sessionHash, session_expires_at: claims.exp, action: command.action, command_sha256: hash(bytes) }),
      redirect: "error", cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    });
    if (!granted.ok) { void granted.body?.cancel().catch(() => {}); return refuse(); }
    const grant = await json(granted.body, 8192) as { version?: unknown; grant?: unknown };
    if (grant?.version !== 1 || typeof grant.grant !== "string" || !/^hm_web_crash_[A-Za-z0-9_-]{1,6000}\.[a-f0-9]{64}$/.test(grant.grant) || claims.exp * 1000 <= Date.now()) return refuse();
    if (request.signal.aborted) return refuse();
    const result = await fetcher(new URL("/api/crash/browser", broker), { method: "POST",
      headers: { Authorization: `Bearer ${grant.grant}`, "Content-Type": "application/json" }, body: bytes,
      redirect: "error", cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]) });
    if (!result.ok) { void result.body?.cancel().catch(() => {}); return refuse([401, 403, 409, 429].includes(result.status) ? result.status : 503); }
    const data = await json(result.body, 2048);
    if (input.action !== "report") return reply(browserCrashConsent.parse({ ...data as object, scope }));
    const state = (data as { state?: unknown })?.state;
    return state === "submitted" || state === "unknown" ? reply({ state, event_id: command.event_id }) : refuse();
  } catch { return refuse(); }
}
