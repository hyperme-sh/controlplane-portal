import { hasExactKeys } from "./exact-keys";
/** Private, unmounted transport. Native assignment/consent verification is mandatory. */
import { randomUUID } from "node:crypto";
export type SessionMeasurementRow = Readonly<{
  ActionId:string; Experiment:string; Variant:string;
  Metric:"session_failure_rate"|"error_rate"|"latency_ms"; ObservedAt:number; Value:number;
}>;
export type VerifiedSessionExchange = Readonly<{
  variant:string; operation:"portal-scoped-session"|"portal-network-session"; body:string; bearer:string;
  /** Native owner checks current verified assignment, identity and consent. */
  current:()=>boolean;
  refused?:()=>void;
  signal?:AbortSignal;
}>;
export type SessionObserverOptions = {
  enabled?:boolean;
  binding?:Readonly<{relayOrigin:string; relaySecret:string; experiment:string;
    variants:readonly string[]; tenant:string; sampleEvery:number}>;
  /** Synchronous enqueue into the separate, bounded private server DCR publisher. */
  publish?:(rows:readonly SessionMeasurementRow[])=>boolean;
  transport?:typeof fetch;
  /** Server construction dependency for deterministic unit tests; never request input. */
  createAction?:()=>string;
};
const label = /^[a-z][a-z0-9_-]{0,63}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const unavailable = () => Error("Measured session exchange unavailable");

export function createExperimentSessionObserver(options:SessionObserverOptions = {}) {
  // Disabled construction does not inspect credentials or require publisher resources.
  if(options.enabled !== true) return Object.freeze({exchange:async (_input:VerifiedSessionExchange):Promise<Response|null> => null, close() {}});
  const raw = options.binding;
  if(!raw || !label.test(raw.experiment) || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(raw.tenant) || raw.tenant === "00000000-0000-0000-0000-000000000000" || !/^[a-f0-9]{64}$/.test(raw.relaySecret) ||
     !Number.isSafeInteger(raw.sampleEvery) || raw.sampleEvery < 1 || raw.sampleEvery > 10000 ||
     raw.variants.length < 2 || raw.variants.length > 8 || new Set(raw.variants).size !== raw.variants.length ||
     raw.variants.some(value=>!label.test(value)) || typeof options.publish !== "function") throw Error("Invalid private observer binding");
  let origin:URL;
  try {origin = new URL(raw.relayOrigin);} catch {throw Error("Invalid private observer origin");}
  if(origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw Error("Invalid private observer origin");
  const binding = Object.freeze({...raw,variants:Object.freeze([...raw.variants])});
  const endpoint = origin.origin + "/v1/observe", transport = options.transport ?? fetch;
  const createAction = options.createAction ?? randomUUID, publish = options.publish;
  const running = new Set<AbortController>();
  let closed = false, lastIssued = -1;
  const admitted:number[] = [];
  return Object.freeze({
    close() {closed = true; for(const controller of running) controller.abort();},
    async exchange(input:VerifiedSessionExchange):Promise<Response|null> {
      if(closed) throw unavailable();
      const current = () => {try{return !closed && !input.signal?.aborted && input.current() === true;}catch{return false;}};
      const variant = input.variant;
      if(!current() || !binding.variants.includes(variant) ||
         !["portal-scoped-session","portal-network-session"].includes(input.operation) ||
         !/^[A-Za-z0-9._~+/=-]{1,8192}$/.test(input.bearer) || input.body.length > 4096) throw unavailable();
      const body = JSON.parse(input.body), scoped = input.operation === "portal-scoped-session";
      if(!body || !hasExactKeys(body, scoped ? ["organization_id", "tenant_id"] : ["tenant_id"]) ||
         body.tenant_id !== binding.tenant || scoped && (typeof body.organization_id !== "string" ||
         !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(body.organization_id) ||
         body.organization_id === "00000000-0000-0000-0000-000000000000")) throw unavailable();
      const action = createAction();
      if(!uuid.test(action)) throw unavailable();
      if(BigInt("0x"+action.replaceAll("-","")) % BigInt(binding.sampleEvery)) return null;
      const issued = Math.floor(Date.now()/1000);
      if(issued < lastIssued) return null;
      lastIssued = issued;
      while(admitted.length && admitted[0] <= issued-60) admitted.shift();
      // A timed-out transport that ignores abort still occupies its bounded slot.
      if(admitted.length >= 60 || running.size >= 8) return null;
      const attribution = JSON.stringify({action,experiment:binding.experiment,variant,operation:input.operation,issued});
      if(attribution.length > 512) throw unavailable();
      admitted.push(issued);
      const controller = new AbortController(); running.add(controller);
      const started = performance.now(); let observed = false, failed = true, sessionFailed = true, refused = false;
      let rejectAbort:(reason:Error)=>void = () => {};
      const onAbort = () => rejectAbort(unavailable());
      const abort = () => controller.abort();
      const interrupted = new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});
      controller.signal.addEventListener("abort",onAbort,{once:true});
      input.signal?.addEventListener("abort",abort,{once:true});
      const timer = setTimeout(abort,3000);
      const work = (async()=>{
        let response:Response|undefined;
        try {
          if(!current() || controller.signal.aborted) throw unavailable();
          response = await transport(endpoint,{method:"POST",body:input.body,redirect:"error",cache:"no-store",credentials:"omit",signal:controller.signal,
            headers:{"Accept-Encoding":"identity",Authorization:`Bearer ${binding.relaySecret}`,"Content-Type":"application/octet-stream","X-Experiment-Attribution":attribution,"X-Experiment-Session-Bearer":input.bearer}});
          if(controller.signal.aborted) throw unavailable();
          if(response.headers.get("x-experiment-action") !== action) throw unavailable();
          observed = true;
          refused = response.status === 401 || response.status === 403;
          if(refused) input.refused?.();
          if((response.headers.get("content-encoding") ?? "identity").trim().toLowerCase() !== "identity") throw unavailable();
          if(response.redirected || response.status >= 300 && response.status < 400) throw unavailable();
          const reader = response.body?.getReader(), chunks:Uint8Array[] = []; let size = 0;
          const cancel = () => {void reader?.cancel().catch(()=>{});};
          controller.signal.addEventListener("abort",cancel,{once:true});
          try {
            if(reader) while(true) {
              const part = await reader.read();
              if(controller.signal.aborted) throw unavailable();
              if(part.done) break;
              size += part.value.byteLength; if(size > 65536) throw unavailable(); chunks.push(part.value);
            }
          } finally {controller.signal.removeEventListener("abort",cancel);cancel();reader?.releaseLock();}
          if(!current() || controller.signal.aborted) throw unavailable();
          const etag = response.headers.get("etag");
          if(etag && etag.length > 256) throw unavailable();
          const result = new Response(size ? Buffer.concat(chunks) : null,{status:response.status,
            headers:{"Content-Type":"application/json","Cache-Control":"no-store",...(etag ? {ETag:etag} : {})}});
          failed = response.status >= 500;
          sessionFailed = !response.ok;
          return result;
        } finally {
          if(response?.body && !response.body.locked) void response.body.cancel().catch(()=>{});
          running.delete(controller);
        }
      })();
      try {return await Promise.race([work,interrupted]);}
      catch {throw unavailable();}
      finally {
        clearTimeout(timer);input.signal?.removeEventListener("abort",abort);controller.signal.removeEventListener("abort",onAbort);controller.abort();
        // Missing relay acknowledgement is a missing observation, not an invented measurement.
        if(observed && !refused && current()) {
          const duration = performance.now()-started, at = Math.floor(Date.now()/1000);
          if(Number.isFinite(duration) && duration >= 0 && at >= issued && at-issued <= 60) {
            const values = [["latency_ms",duration],["error_rate",Number(failed)],["session_failure_rate",Number(sessionFailed)]] as const;
            const rows = Object.freeze(values.map(([Metric,Value])=>Object.freeze({ActionId:action,Experiment:binding.experiment,Variant:variant,Metric,ObservedAt:at,Value})));
            try {publish(rows);} catch { /* An out-of-band delivery failure cannot change the exchange. */ }
          }
        }
      }
    },
  });
}
