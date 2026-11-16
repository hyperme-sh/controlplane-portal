import { createExperimentState } from "./experiment-state";
import { createPortalMeasurements } from "./experiment-measurements";
import { nightlyClaim, requireNightlyScope, requireNightlySuite } from './nightly-run';
import { matchesBrowserOrigin } from "./experiment-origin";
import { createHmac, createPublicKey, randomUUID } from "node:crypto";
import { decodeJwt } from "jose";
import { createCachedExperimentProvider } from "./experiment-cache-provider";
import { createExperimentRecords } from "./experiment-records";
import { createExperimentPrivacy, clearExperimentCookies, experimentConsentCookie, experimentCookie } from "./experiment-privacy";
import { createExperimentOutbox } from "./experiment-outbox";
import { createExperimentRuntime, type ExperimentSink } from "./experiment-runtime";
import { createManualExperimentClient } from "./experiment-telemetry";
import { boundedExperimentJson, experimentPrincipal, ExperimentTenantDenied } from "./experiment-authority";
import type { ExperimentNativeSession } from "./experiment-identity";

type Binding = { tenant: string; secret: string; previousSecrets: string[]; publicKey: string; storageOrigin: string; cacheKey: string; outboxKey: string;
  primaryConnection: string; secondaryConnection: string | null; primaryV2: boolean; secondaryV2: boolean };
const definitions = [{ key: "workspace-welcome", control: "control", variants: ["control", "welcome"], metrics: ["workspace_opened"] }];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fields = (value: object, names: string[]) => Object.keys(value).sort().join() === names.sort().join();
function origin(value: string | undefined) { const url = new URL(value ?? ""); if (url.protocol !== "https:" || url.origin !== value) throw Error("HTTPS origin required"); return url.origin; }
function reply(body: unknown, status = 200, cookies: readonly string[] = []) {
  const response = Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
  for (const cookie of cookies) response.headers.append("Set-Cookie", cookie);
  return response;
}
const lifetime = (cookies: readonly string[], expires: number) => cookies.map(c => c.replace(/Max-Age=\d+/, `Max-Age=${Math.max(0, Math.floor((expires - Date.now()) / 1000))}`));

/** Configuration is immutable and tenant-indexed; no request changes global
 * tenant state. Every request obtains fresh membership from User authority. */
export function createPortalExperimentConsumer(env: Record<string, string | undefined>) {
  const site = origin(env.PORTAL_EXPERIMENT_ORIGIN), userOrigin = origin(env.PORTAL_EXPERIMENT_USER_ORIGIN);
  const raw = env.PORTAL_EXPERIMENT_BINDINGS ?? "";
  if (raw.length > 65536) throw Error("Bounded experiment bindings required");
  const bindings = JSON.parse(raw) as Binding[];
  if (!Array.isArray(bindings) || !bindings.length || bindings.length > 16) throw Error("Explicit experiment bindings required");
  const seen = new Set<string>();
  for (const b of bindings) {
    if (!b || !fields(b, ["tenant","secret","previousSecrets","publicKey","storageOrigin","cacheKey","outboxKey","primaryConnection","secondaryConnection","primaryV2","secondaryV2"]) ||
        typeof b.tenant !== "string" || !uuid.test(b.tenant) || b.tenant === "00000000-0000-0000-0000-000000000000" || typeof b.secret !== "string" || !/^[a-f0-9]{64}$/.test(b.secret) ||
        !Array.isArray(b.previousSecrets) || b.previousSecrets.length > 3 || b.previousSecrets.some(k => typeof k !== "string" || !/^[a-f0-9]{64}$/.test(k)) ||
        typeof b.publicKey !== "string" || b.publicKey.includes("PRIVATE") || typeof b.primaryConnection !== "string" ||
        b.secondaryConnection !== null && typeof b.secondaryConnection !== "string" || typeof b.primaryV2 !== "boolean" || typeof b.secondaryV2 !== "boolean") throw Error("Invalid experiment binding");
    origin(b.storageOrigin);
    const publicKey = createPublicKey(b.publicKey);
    if (publicKey.asymmetricKeyType !== "ed25519") throw Error("Ed25519 public key required");
    for (const value of [b.tenant, b.secret, ...b.previousSecrets, b.cacheKey, b.outboxKey, publicKey.export({ type: "spki", format: "pem" }).toString()]) {
      if (typeof value !== "string" || !value || seen.has(value)) throw Error("Distinct tenant credentials required"); seen.add(value);
    }
  }
  const defaultTenant = env.PORTAL_EXPERIMENT_DEFAULT_TENANT ?? "";
  if (!bindings.some(b => b.tenant === defaultTenant)) throw Error("Configured anonymous tenant required");
  const build = async (b: Binding) => {
    const secret = Buffer.from(b.secret, "hex"), previousSecrets = b.previousSecrets.map(k => Buffer.from(k, "hex"));
    const privacy = createExperimentPrivacy({ tenant: b.tenant, origin: site, secret, previousSecrets });
    const measurements = await createPortalMeasurements(env, b.tenant, bindings.flatMap(value => [value.secret, ...value.previousSecrets, value.cacheKey, value.outboxKey]));
    const records = createExperimentRecords({ origin: b.storageOrigin, tenant: b.tenant, cacheKey: b.cacheKey, outboxKey: b.outboxKey, measureRead: measurements?.read });
    const sinks: Record<string, ExperimentSink> = {};
    for (const [name, connection, v2] of [["primary", b.primaryConnection, b.primaryV2], ["secondary", b.secondaryConnection, b.secondaryV2]] as const) {
      if (connection === null) continue;
      const client = await createManualExperimentClient(connection);
      sinks[name] = { supportedEventTypes: v2 ? ["experiment.exposure.v1", "experiment.conversion.v2"] : ["experiment.exposure.v1"],
        send: event => client.trackEvent({ name: event.event_type, properties: {...event.payload,...(nightlyClaim()?{nightly_run:nightlyClaim()!.run,nightly_generation:nightlyClaim()!.generation}:{})}, eventId: event.event_id }) };
    }
    const provider = await createCachedExperimentProvider({ records: records.cache, publicKey: createPublicKey(b.publicKey), domain: `portal-${b.tenant.replaceAll("-", "")}` });
    const outbox = (consent: { id: string; retentionUntil: number }, authenticated = () => true) => createExperimentOutbox({ measurementValidity: measurements?.accepted, store: records.outbox,
      consentId: consent.id, retentionUntil: consent.retentionUntil, sinks, permitted: authenticated, healthy: key => provider.guardrailHealthy(key) });
    return { b, privacy, provider, outbox, secret, previousSecrets, sinks, measurements };
  };
  const apps = new Map<string, Promise<Awaited<ReturnType<typeof build>>>>();
  const app = (tenant: string) => {
    const b = bindings.find(b => b.tenant === tenant); if (!b) throw Error("Tenant not configured");
    if (!apps.has(tenant)) apps.set(tenant, build(b).catch(error => { apps.delete(tenant); throw error; }));
    return apps.get(tenant)!;
  };
  let active = 0;
  return {
    async close() { for (const pending of apps.values()) { const current=await pending; current.measurements?.close(); await current.provider.close(); } },
    async sessionScope(input: { tenant:string; cookies:string; session:ExperimentNativeSession; signal?:AbortSignal;
        operation:"portal-scoped-session"|"portal-network-session"; body:string }, direct:()=>Promise<Response>):Promise<Response> {
      if(env.PORTAL_SESSION_MEASUREMENTS_ENABLED !== "1" || env.PORTAL_MEASUREMENTS_ENABLED !== "1" ||
         env.PORTAL_EXPERIMENTS_ENABLED !== "1" || !input.session || input.session.nightly_run !== undefined) return direct();
      if(!bindings.some(binding=>binding.tenant===input.tenant)) return direct();
      // Optional measurement admission must not prevent a native exchange.
      const prepare=async()=>{
        // Membership comes from native User authority, never the browser selection.
        const principal=await experimentPrincipal({session:input.session,cookies:input.cookies,tenant:input.tenant,defaultTenant,userOrigin});
        if(principal===null) return null;
        const current=await app(input.tenant), consent=await current.privacy.privacy(input.cookies);
        if(!consent || !current.measurements?.session) return null;
        const permitted=()=>!input.signal?.aborted && Date.now()<consent.retentionUntil &&
          !input.session!.authError && input.session!.accessTokenExpiresAt!>Date.now() && Date.parse(input.session!.expires!)>Date.now();
        const queue=current.outbox(consent,permitted);
        if(!await queue.active()) return null;
        await current.provider.refresh();
        if(!current.provider.guardrailHealthy("workspace-welcome")) return null;
        const scoped=(key:Uint8Array)=>createHmac("sha256",createHmac("sha256",key).update(consent.id).digest()).update(`portal.experiments.v1\0${input.tenant}`).digest();
        const state=await createExperimentState({secret:scoped(current.secret),previousSecrets:current.previousSecrets.map(scoped)})(input.cookies,principal,definitions);
        const assigned=state.assignment("workspace-welcome");
        if(!assigned || !permitted()) return null;
        const scope={experiment:"workspace-welcome",variant:assigned.variant,current:()=>permitted()&&current.provider.guardrailHealthy("workspace-welcome")};
        return {current,assigned,scope,queue};
      };
      let ready:Awaited<ReturnType<typeof prepare>>;
      try {ready=await prepare();}catch{return direct();}
      if(!ready)return direct();
      const {current,assigned,scope,queue}=ready;
      return current.measurements!.run(scope,async()=>{
        try {
          let measured=await current.measurements!.session!({variant:assigned.variant,operation:input.operation,body:input.body,
            bearer:input.session!.accessToken!,current:scope.current,signal:input.signal,refused:()=>current.measurements!.accepted(false)});
          if(!measured) return direct();
          if(measured.ok) {
            try {
              const value=await boundedExperimentJson(measured) as {access_token?:unknown;expires_in?:unknown};
              if(!value||typeof value.access_token!=="string"||!value.access_token||value.access_token.length>16384||
                typeof value.expires_in!=="number"||!Number.isFinite(value.expires_in)||value.expires_in<=0)throw Error("Invalid native session reply");
              measured=Response.json(value,{status:measured.status,headers:{"Cache-Control":"no-store"}});
            }catch{current.measurements!.accepted(false);throw Error("Invalid native session reply");}
          }
          // Auth refusals revoke measurement authority; tokens/identity never enter rows.
          if(measured.status===401 || measured.status===403) current.measurements!.accepted(false);
          return measured;
        } finally {
        // Recheck the native consent ledger even after transport failure.
        try {if(!await queue.active()) current.measurements!.accepted(false);}
        catch {current.measurements!.accepted(false);}
        }
      });
    },
    async handle(request: Request, session: ExperimentNativeSession) {
      if (!matchesBrowserOrigin(request, new URL(site))) return reply({ error: "Same-origin request required" }, 403);
      if (request.method !== "POST" || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || request.headers.has("content-encoding")) return reply({ error: "JSON request required" }, 415);
      if (active >= 8) return reply({ error: "Experiments busy" }, 429);
      active++;
      try {
        const body = await boundedExperimentJson(new Response(request.body)) as Record<string, unknown>;
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            !(body.action === "status" || body.action === "evaluate" ? fields(body,["action","tenant"]) :
              body.action === "consent" ? fields(body,["action","tenant","allowed"]) && typeof body.allowed === "boolean" :
              body.action === "exposure" || body.action === "conversion" ? fields(body,["action","tenant","display","eventId"]) : false)) return reply({ error: "Invalid experiment request" }, 400);
        const tenant = body.tenant === null ? defaultTenant : body.tenant;
        requireNightlySuite('flags-portal-browser');
        if(typeof tenant==='string')requireNightlyScope(tenant,site);
        const cookies = request.headers.get("cookie") ?? "", token = experimentCookie(cookies, experimentConsentCookie);
        let oldTenant: string | null = null;
        try { const candidate = token ? decodeJwt(token).tenant : null; if (typeof candidate === "string" && bindings.some(b => b.tenant === candidate)) oldTenant = candidate; } catch { /* Invalid cookies can still be cleared. */ }
        const old = typeof oldTenant === "string" ? await app(oldTenant) : null;
        const oldConsent = old ? await old.privacy.privacy(cookies, true) : null;
        const enabled = env.PORTAL_EXPERIMENTS_ENABLED === "1";
        // Deletion depends only on the signed consent, not login or enablement.
        if (body.action === "consent" && body.allowed === false) {
          if (old && oldConsent) await old.outbox(oldConsent).erase();
          return reply({ consented: false, withdrawalVerified: oldConsent !== null || !cookies.split(";").some(part => part.trim().startsWith(experimentConsentCookie + "=")) }, 200, clearExperimentCookies());
        }
        if (typeof tenant !== "string" || !bindings.some(b => b.tenant === tenant)) {
          if (body.action === "status") return reply({ enabled: false, consented: !!oldConsent && oldConsent.retentionUntil > Date.now(), tenant: null, variant: "control" });
          return reply({ error: "Tenant unavailable" }, 403);
        }
        if (!enabled) return body.action === "status" ? reply({ enabled: false, consented: !!oldConsent && oldConsent.retentionUntil > Date.now(), tenant, variant: "control" }) : reply({ error: "Experiments disabled" }, 503);
        // Signed privacy status and withdrawal do not depend on User uptime.
        // A changed selection can discard old scope without granting new scope.
        if (body.action === "status") {
          if (old && oldConsent && oldTenant !== tenant) {
            await old.outbox(oldConsent).erase();
            return reply({ enabled: true, consented: false, tenant, variant: "control" }, 200, clearExperimentCookies());
          }
          return reply({ enabled: true, consented: !!oldConsent && oldConsent.retentionUntil > Date.now(), tenant, variant: "control" });
        }
        const principal = await experimentPrincipal({ session, cookies, tenant, defaultTenant, userOrigin });
        const current = await app(tenant);
        if (old && oldConsent && oldTenant !== tenant) {
          await old.outbox(oldConsent).erase();
          return reply({ enabled: true, consented: false, tenant, variant: "control" }, 200, clearExperimentCookies());
        }
        if (body.action === "consent" && old && oldConsent) await old.outbox(oldConsent).erase();
        if (body.action === "consent") return reply({ consented: true, tenant }, 200, [...clearExperimentCookies(), await current.privacy.consent(),
          `__Host-portal-experiment-id=${randomUUID()}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400`]);
        const consent = await current.privacy.privacy(cookies);
        if (!consent) return reply({ enabled: true, consented: consent !== null, tenant, variant: "control" });
        const authenticated = () => session === null || !!session.accessTokenExpiresAt && session.accessTokenExpiresAt > Date.now() && Date.parse(session.expires ?? "") > Date.now();
        const queue = current.outbox(consent, authenticated);
        if (!await queue.active()) return reply({ enabled: true, consented: false, tenant, variant: "control" }, 200, clearExperimentCookies());
        const displayed = typeof body.display === "string" ? await current.privacy.displayed(body.display, consent.id) : null;
        const open = createExperimentRuntime({ tenant, secret: createHmac("sha256", current.secret).update(consent.id).digest(),
          previousSecrets: current.previousSecrets.map(k => createHmac("sha256", k).update(consent.id).digest()), provider: current.provider, experiments: definitions, outbox: queue,
          measure: current.measurements ? (scope, work) => current.measurements!.run({...scope,current:()=>scope.current() && authenticated()},work) : undefined,
          sinks: [{ supportedEventTypes: Object.values(current.sinks).every(s => s.supportedEventTypes.includes("experiment.conversion.v2")) ? ["experiment.exposure.v1","experiment.conversion.v2"] : ["experiment.exposure.v1"], send: async event => { await queue.flush(event.event_id); } }] });
        const context = await open({ cookies, verifiedPrincipal: principal,
          privacy: () => ({ consent: authenticated(), deletionRequested: false, retentionUntil: consent.retentionUntil }), ...(displayed ? { verifiedDisplay: displayed } : {}) });
        if (body.action === "evaluate") {
          const selected = await context.evaluate("workspace-welcome");
          const until = Math.min(current.provider.validUntil() ?? 0, consent.retentionUntil / 1000,
            session ? Math.min(session.accessTokenExpiresAt!, Date.parse(session.expires!)) / 1000 : Infinity);
          return reply({ enabled: true, consented: true, tenant, variant: selected.variant, cohort: selected.assignment_hash, expiresAt: until,
            display: await current.privacy.display(selected, consent.id) }, 200, lifetime(await context.cookies(), consent.retentionUntil));
        }
        if (!displayed || typeof body.eventId !== "string" || body.action === "conversion" && principal === null) return reply({ error: "Displayed assignment required" }, 400);
        const accepted = await context.record("workspace-welcome", body.eventId, body.action === "conversion" ? "workspace_opened" : undefined);
        return reply({ accepted }, accepted ? 200 : 503, lifetime(await context.cookies(), consent.retentionUntil));
      } catch (error) {
        if (error instanceof ExperimentTenantDenied) return reply({ error: "Tenant selection refused" }, 403);
        return reply({ error: "Experiment scope unavailable" }, 503);
      }
      finally { active--; }
    },
  };
}
