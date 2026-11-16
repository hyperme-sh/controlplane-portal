import {nightlyContext,requireNightlyClaim} from './nightly-run';
import type { ExperimentNativeSession } from "./experiment-identity";
export class ExperimentTenantDenied extends Error {}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export async function boundedExperimentJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader(); if (!reader) throw Error("Missing response");
  const chunks: Uint8Array[] = []; let size = 0, timedOut = false;
  const timer = setTimeout(() => { timedOut = true; void reader.cancel(); }, 3000);
  try {
    while (true) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength; if (size > 32768) throw Error("Response limit"); chunks.push(next.value); }
    if (timedOut) throw Error("Response timeout");
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally { clearTimeout(timer); await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
/** Resolve selection through the native session and User authority on every
 * request. A browser tenant field is a selection, never membership authority. */
export async function experimentPrincipal(input: { session: ExperimentNativeSession; cookies: string; tenant: string; defaultTenant: string; userOrigin: string }, fetcher: typeof fetch = fetch): Promise<string | null> {
  if (!uuid.test(input.tenant) || input.tenant === "00000000-0000-0000-0000-000000000000") throw Error("Invalid tenant");
  const session = input.session;
  if (session === null) {
    if (/(?:^|;\s*)(?:__Secure-)?(?:authjs|next-auth)\.session-token(?:\.\d+)?=/.test(input.cookies)) throw Error("Verified session unavailable");
    if (input.tenant !== input.defaultTenant) throw new ExperimentTenantDenied("Tenant selection refused");
    return null;
  }
  const validUntil = () => !session.authError && typeof session.accountSubject === "string" && !!session.accountSubject.trim() &&
    session.accountSubject.length <= 512 && !session.accountSubject.startsWith("apikey:") && !/[\x00-\x1f\x7f]/.test(session.accountSubject) &&
    typeof session.accessToken === "string" && !!session.accessToken && Number.isFinite(session.accessTokenExpiresAt) && session.accessTokenExpiresAt! > Date.now() &&
    typeof session.expires === "string" && Date.parse(session.expires) > Date.now();
  if (!validUntil()) throw Error("Verified session unavailable");
  const url = new URL(input.userOrigin);
  if (url.protocol !== "https:" || url.origin !== input.userOrigin) throw Error("Trusted User origin required");
  const run=nightlyContext();
  if(run){
    if(url.origin!=='https://api.test.hyperme.sh'||input.tenant!==run.binding.scope.tenant)throw Error('nightly-run-refused');
    await requireNightlyClaim(session.nightly_run,session.accountSubject);
  }
  const response = await fetcher(url.origin + "/api/v1/authority/contexts", { headers: { Authorization: `Bearer ${session.accessToken}`, ...(run?{"X-Nightly-Run-Grant":run.grant}:{}) },
    cache: "no-store", redirect: "error", credentials: "omit", signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw Error("Tenant authority unavailable");
  const value = await boundedExperimentJson(response) as { tenants?: Array<{ id?: string }> };
  if (!value || !Array.isArray(value.tenants) || value.tenants.length > 128 || value.tenants.some(t => !t || typeof t.id !== "string" || !uuid.test(t.id)) ||
      !validUntil()) throw Error("Tenant authority unavailable");
  if (!value.tenants.some(t => t.id === input.tenant)) throw new ExperimentTenantDenied("Tenant selection refused");
  return session.accountSubject!;
}
