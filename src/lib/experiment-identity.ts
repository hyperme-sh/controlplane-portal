import { nightlyClaim, requireNightlyClaim, requireNightlyScope, requireNightlySuite } from './nightly-run';
import { createPrivateKey, type KeyObject } from "node:crypto";
import { constants, closeSync, fstatSync, openSync, readSync } from "node:fs";
import { isAbsolute } from "node:path";
import { SignJWT } from "jose";

export type ExperimentIdentitySettings = Readonly<{ origin: string; issuer: string; tenant: string; keyFile: string }>;
export type ExperimentNativeSession = { nightly_run?: unknown; accountSubject?: string; accessToken?: string; accessTokenExpiresAt?: number; expires?: string; authError?: string } | null;
function origin(value: string | undefined): string {
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash) throw Error("Invalid experiment identity origin");
  return url.origin;
}
export function experimentIdentitySettings(env: Record<string, string | undefined>): ExperimentIdentitySettings | null {
  if (env.EXPERIMENT_IDENTITY_ENABLED !== "1") return null;
  const site = origin(env.EXPERIMENT_HYPERMESH_ORIGIN), issuer = origin(env.EXPERIMENT_PORTAL_ORIGIN);
  const tenant = env.EXPERIMENT_HYPERMESH_TENANT ?? "", keyFile = env.EXPERIMENT_IDENTITY_KEY_FILE ?? "";
  if (site === issuer || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(tenant) ||
      tenant === "00000000-0000-0000-0000-000000000000" || !isAbsolute(keyFile)) throw Error("Invalid experiment identity binding");
  return Object.freeze({ origin: site, issuer, tenant, keyFile });
}
export function experimentIdentityHeaders(settings: ExperimentIdentitySettings): Record<string, string> {
  return { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
    Vary: "Origin", "Access-Control-Allow-Origin": settings.origin, "Access-Control-Allow-Credentials": "true" };
}
export function identityOriginAllowed(request: Request, settings: ExperimentIdentitySettings): boolean {
  return new URL(request.url).origin === settings.issuer && request.headers.get("origin") === settings.origin;
}
export function identityPreflight(request: Request, settings: ExperimentIdentitySettings): Response {
  if (!identityOriginAllowed(request, settings) || request.headers.get("access-control-request-method") !== "POST" ||
      request.headers.get("access-control-request-headers")?.trim().toLowerCase() !== "content-type") return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: { ...experimentIdentityHeaders(settings),
    "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "300" } });
}
export function readExperimentIdentityKey(path: string): KeyObject {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.() || stat.mode & 0o077 || stat.size > 4096) throw Error("Private experiment key required");
    const bytes = Buffer.alloc(4097), count = readSync(fd, bytes, 0, bytes.length, 0);
    if (!count || count > 4096 || count !== stat.size) throw Error("Invalid experiment key");
    const key = createPrivateKey(bytes.subarray(0, count));
    if (key.asymmetricKeyType !== "ed25519" || key.type !== "private") throw Error("Ed25519 experiment key required");
    return key;
  } finally { closeSync(fd); }
}
async function nonce(request: Request): Promise<string | null> {
  const reader = request.body?.getReader(); if (!reader) return null;
  let timeout = false;
  const timer = setTimeout(() => { timeout = true; void reader.cancel().catch(() => {}); }, 3000);
  let bytes = Buffer.alloc(0);
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      if (bytes.length + part.value.byteLength > 256) return null;
      bytes = Buffer.concat([bytes, part.value]);
    }
    if (timeout) return null;
    const value = JSON.parse(bytes.toString("utf8"));
    return value && typeof value === "object" && Object.keys(value).join() === "nonce" && typeof value.nonce === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.nonce) ? value.nonce : null;
  } catch { return null; }
  finally { clearTimeout(timer); await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
/** Auth.js supplies this session through its authenticated route wrapper. The
 * browser supplies only a nonce; this assertion grants no account/API access. */
export async function issueExperimentIdentity(request: Request, session: ExperimentNativeSession,
  settings: ExperimentIdentitySettings, loadKey = readExperimentIdentityKey): Promise<Response> {
  const reply = (body: unknown, status: number) => Response.json(body, { status, headers: experimentIdentityHeaders(settings) });
  if (!identityOriginAllowed(request, settings)) return new Response(null, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || request.headers.has("content-encoding")) return reply({ error: "JSON nonce required" }, 415);
  const challenge = await nonce(request);
  if (!challenge) return reply({ error: "Invalid nonce" }, 400);
  try {
    requireNightlySuite('flags-hypermesh-browser');
    requireNightlyScope(settings.tenant,settings.issuer);
    const key = loadKey(settings.keyFile);
    const now = Math.floor(Date.now() / 1000), expires = now + 60;
    let subject: string | null = null;
    if (session === null) {
      if (/(?:^|;\s*)(?:__Secure-)?(?:authjs|next-auth)\.session-token(?:\.\d+)?=/.test(request.headers.get("cookie") ?? "")) return reply({ error: "Verified session unavailable" }, 401);
    } else {
      if (!session || session.authError || typeof session.accountSubject !== "string" || !session.accountSubject.trim() || session.accountSubject.length > 512 ||
          session.accountSubject.startsWith("apikey:") || /[\x00-\x1f\x7f]/.test(session.accountSubject) || typeof session.accessToken !== "string" || !session.accessToken ||
          !Number.isFinite(session.accessTokenExpiresAt) || session.accessTokenExpiresAt! < expires * 1000 ||
          typeof session.expires !== "string" || !Number.isFinite(Date.parse(session.expires)) || Date.parse(session.expires) < expires * 1000) return reply({ error: "Verified session unavailable" }, 503);
      subject = session.accountSubject;
    }
    if(session)await requireNightlyClaim(session.nightly_run, subject??undefined);
    const assertion = await new SignJWT({ tenant: settings.tenant, nonce: challenge, subject,...(nightlyClaim()?{nightly_run:nightlyClaim()}:{}) })
      .setProtectedHeader({ alg: "EdDSA", typ: "hypermesh-experiment-identity-v1" }).setIssuer(settings.issuer).setAudience(settings.origin)
      .setIssuedAt(now).setExpirationTime(expires).sign(key);
    if (Date.now() >= expires * 1000) return reply({ error: "Verified session unavailable" }, 503);
    return reply({ assertion }, 200);
  } catch { return reply({ error: "Experiment identity unavailable" }, 503); }
}
