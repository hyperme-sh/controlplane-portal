import { hasExactKeys } from "./exact-keys";
import { createExperimentSessionObserver } from "./experiment-session-observer";
import { AsyncLocalStorage } from "node:async_hooks";
import { createExperimentDependencyObserver } from "./experiment-dependency-observer";
import { createMeasurementPublisher, privateMeasurementSecret, type MeasurementRow } from "./experiment-measurement-publisher";

type Scope = { experiment: string; variant: string; current(): boolean };

/** Only a verified runtime callback installs scope. No browser handler can report rows. */
export function measurementScope(observer: ReturnType<typeof createExperimentDependencyObserver>, publish: (rows: readonly MeasurementRow[]) => boolean = () => false) {
  const storage = new AsyncLocalStorage<Scope & { accepted: boolean; pending: (readonly MeasurementRow[])[] }>();
  return Object.freeze({
    async run<T>(scope: Scope, work: () => Promise<T>): Promise<T> {
      if (scope.experiment !== "workspace-welcome" || !["control", "welcome"].includes(scope.variant) || !scope.current())
        return Promise.reject(Error("Measurement context unavailable"));
      const context = { ...scope, accepted: true, pending: [] as (readonly MeasurementRow[])[] };
      try { return await storage.run(context, work); }
      finally {
        // A successfully returned ledger must pass the native consent check
        // before its observations leave this scope. Any observed revocation or
        // invalid ledger invalidates the whole operation, including earlier rows.
        try { if (context.accepted && context.current()) for (const rows of context.pending) publish(rows); }
        catch { /* Measurement delivery never changes the native result. */ }
        context.pending.length = 0;
      }
    },
    stage(rows: readonly MeasurementRow[]): boolean {
      const scope = storage.getStore();
      if (!scope || !scope.accepted || !scope.current() || scope.pending.length >= 64) return false;
      scope.pending.push(rows); return true;
    },
    accepted(allowed: boolean) {
      const scope = storage.getStore();
      if (scope && !allowed) { scope.accepted = false; scope.pending.length = 0; }
    },
    read(name: string, signal?: AbortSignal): Promise<Response | null> {
      const scope = storage.getStore();
      if (!scope) return Promise.resolve(null);
      return observer.read({ variant: scope.variant, recordName: name, current: scope.current, signal });
    },
  });
}

export async function createPortalMeasurements(env: Record<string,string|undefined>, tenant: string, excluded: readonly string[]) {
  if(env.PORTAL_MEASUREMENTS_ENABLED !== "1") return undefined;
  const raw = env.PORTAL_MEASUREMENTS_BINDINGS ?? "";
  if(raw.length>65536) throw Error("Bounded measurement bindings required");
  const bindings = JSON.parse(raw);
  if(!Array.isArray(bindings)||bindings.length>16||!bindings.length) throw Error("Measurement bindings required");
  const tenants=new Set(), ids=new Set(), rules=new Set(), secrets=new Set(excluded);
  const loaded=[];
  for(const b of bindings) {
    if(!b || !hasExactKeys(b, ["clientId", "directory", "endpoint", "relayOrigin", "relaySecretFile", "rule", "sampleEvery", "secretFile", "tenant"]) ||
       typeof b.tenant!=="string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(b.tenant) || tenants.has(b.tenant) || ids.has(b.clientId) || rules.has(b.rule)) throw Error("Separate tenant measurement bindings required");
    tenants.add(b.tenant);ids.add(b.clientId);rules.add(b.rule);
    const secret=await privateMeasurementSecret(b.secretFile), relaySecret=await privateMeasurementSecret(b.relaySecretFile);
    for(const value of [secret,relaySecret]) {if(secrets.has(value)) throw Error("Separate measurement credentials required");secrets.add(value);}
    loaded.push({...b,secret,relaySecret});
  }
  const b=loaded.find(b=>b.tenant===tenant);if(!b) throw Error("Measurement tenant unavailable");
  const publisher=createMeasurementPublisher({endpoint:b.endpoint,rule:b.rule,directory:b.directory,clientId:b.clientId,secret:b.secret});
  const observer=createExperimentDependencyObserver({enabled:true,publish:rows=>scope.stage(rows),binding:{relayOrigin:b.relayOrigin,relaySecret:b.relaySecret,experiment:"workspace-welcome",variants:["control","welcome"],operation:"portal-outbox-read",recordPrefix:"portal-outbox-",sampleEvery:b.sampleEvery}});
  const scope=measurementScope(observer,publisher.publish);
  const sessionObserver = env.PORTAL_SESSION_MEASUREMENTS_ENABLED === "1" ? createExperimentSessionObserver({enabled:true,
    publish:rows=>scope.stage(rows),binding:{relayOrigin:b.relayOrigin,relaySecret:b.relaySecret,tenant,
      experiment:"workspace-welcome",variants:["control","welcome"],sampleEvery:b.sampleEvery}}) : undefined;
  return Object.freeze({...scope, session:sessionObserver?.exchange,
    close(){observer.close();sessionObserver?.close();publisher.close();}});
}
