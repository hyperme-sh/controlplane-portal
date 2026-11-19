"use client";

import Link from "next/link";
import {useSession} from "next-auth/react";
import {certificationAccount,certificationScope,loadCertificationIntents,saveCertificationIntents,type CertificationIntents} from "@/lib/operator/certification-intents";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { hypermeshFetch } from "@/lib/portal-fetch";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { useTenant } from "@/lib/tenant-context";

export type CertificationHost = {
  device_id: string; host_name: string | null; class_id: string;
  certification_state: string; certificate_current: boolean;
  certified_at: string | null; certificate_expires_at: string | null;
  inventory_matches: boolean; heartbeat_at: string | null; heartbeat_fresh: boolean;
  sell_state: string; schedule_hold: boolean; request_supported: boolean; measurement_supported: boolean; measurement_blockers?: string[]; blockers: string[];
  active_plan?: null | {run_id:string;purpose:string;catalog_id:string;expires_at:string};
  benchmark: null | {run_id: string; state: string; decision: string; approved_at: string | null; catalog_id: string; completed_at: string | null};
  latest_job: null | {job_id: string; status: string; created_at: string; completed_at: string | null; dispatch_reason: string | null; result_effects_completed_at: string | null};
};
type MeasurementModel = {catalog_id: string; class_id: string; context_tokens: number; file_hash: string; source_ref: string; image_digest: string};
type Page = {measurement_models: MeasurementModel[]; hosts: CertificationHost[]; next_cursor: string | null; observed_at: string};
const root = "/api/v1/hypermesh/host-qualification/hosts";
const date = (value: string | null) => value ? new Date(value).toLocaleString() : "Not recorded";

export function HostCertification({canRun}: {canRun: boolean}) {
  const {tenantId} = useTenant();
  const {data:session}=useSession();
  const account=certificationAccount(session);
  const enabled = useEdgeQueryEnabled();
  return <HostCertificationPage key={certificationScope(tenantId,account)} accountId={account} tenantId={tenantId} enabled={enabled} canRun={canRun} />;
}

export function HostCertificationPage({tenantId, accountId, enabled, canRun}: {tenantId: string | null; accountId: string|null; enabled: boolean; canRun: boolean}) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selection,setSelection] = useState<Record<string,string>>({});
  const scope=certificationScope(tenantId,accountId);
  const [intents,setIntents]=useState(()=>loadCertificationIntents(scope));
  const intentRef=useRef(intents);
  const authorized=intents.continuation;
  const persist=(value:CertificationIntents)=>{intentRef.current=value;saveCertificationIntents(scope,value);setIntents(value);};
  const query = useQuery({
    queryKey: ["host-certification-admin", tenantId, accountId, cursor], enabled: enabled && Boolean(tenantId),
    queryFn: () => hypermeshFetch<Page>(root + (cursor ? `?after=${encodeURIComponent(cursor)}` : "")),
    refetchInterval: 30_000,
  });
  async function run(host: CertificationHost) {
    if (busy || !canRun || !host.request_supported) return;
    const session = getEdgeAuthSnapshot();
    if (session.tenantId !== tenantId || session.tokenKind !== "tenant_session") {setMessage("Network changed. Refresh the host list before requesting work."); return;}
    const token=session.accessToken;
    const sameSession=()=>getEdgeAuthSnapshot().tenantId===tenantId && getEdgeAuthSnapshot().accessToken===token && getEdgeAuthSnapshot().tokenKind==="tenant_session";
    setBusy(host.device_id); setMessage(null);
    try {
      const result = await hypermeshFetch<{status: string; cert_job_id: string | null}>("/api/v1/hypermesh/host-certification/overrides", {
        method: "POST", body: JSON.stringify({device_id: host.device_id, preempt: false}),
      });
      if (!sameSession()) return;
      setMessage(`Certification window ${result.status} for ${host.host_name ?? host.device_id}. ${result.cert_job_id ? "The agent must finish the job before a certificate is issued." : "No new certificate has been issued."}`);
      await query.refetch();
    } catch (error) {
      if (sameSession()) setMessage(error instanceof Error ? error.message : "Certification request failed. Refresh to inspect current state.");
    } finally {setBusy(null);}
  }
  function recover(host:CertificationHost) {
    const plan=host.active_plan;
    const session=getEdgeAuthSnapshot();
    if(session.tenantId!==tenantId||session.tokenKind!=="tenant_session"||!plan||plan.purpose!=="lab-qualification-v1")return;
    const key=host.device_id+":"+plan.catalog_id;
    if(intentRef.current.attempts[key]!==plan.run_id)return;
    const remaining={...intentRef.current.attempts};delete remaining[key];
    persist({attempts:remaining,continuation:{host:host.host_name??host.device_id,run:plan.run_id}});
    setMessage("Recovered the previously authorized measurement run. No new run was created.");
  }
  async function authorize(host: CertificationHost,model: MeasurementModel) {
    if (busy || !host.measurement_supported) return;
    const session=getEdgeAuthSnapshot();const token=session.accessToken;
    const sameSession=()=>getEdgeAuthSnapshot().tenantId===tenantId && getEdgeAuthSnapshot().accessToken===token && getEdgeAuthSnapshot().tokenKind==="tenant_session";
    if (session.tenantId!==tenantId || session.tokenKind!=="tenant_session") {setMessage("Network changed. Refresh before authorizing measurements.");return;}
    const key=host.device_id+":"+model.catalog_id;
    const id=intentRef.current.attempts[key]??crypto.randomUUID();
    persist({...intentRef.current,attempts:{...intentRef.current.attempts,[key]:id}});
    setBusy(host.device_id);setMessage(null);
    try {
      const result=await hypermeshFetch<{run_id:string}>("/api/v1/hypermesh/host-qualification/runs",{
        method:"POST",body:JSON.stringify({run_id:id,host_name:host.host_name,catalog_id:model.catalog_id,suite_id:"pack-v1"}),
      });
      if (!sameSession())return;
      const remaining={...intentRef.current.attempts};delete remaining[key];
      persist({attempts:remaining,continuation:{host:host.host_name??host.device_id,run:result.run_id}});
      setMessage("Measurement run authorized. Use the command below on the host when it is ready to run.");
      await query.refetch();
    } catch(error) {if(sameSession())setMessage(error instanceof Error?error.message:"Measurement request failed. Retrying this model reuses the same run identity.");}
    finally {setBusy(null);}
  }
  return <section className="space-y-5">
    <h1 className="text-xl font-semibold">Host certification</h1>
    <p>Benchmark approval establishes a reference. A host becomes certified only after its own current inventory-bound measurement is accepted. Selling remains separate.</p>
    <p><Link className="underline" href="/operator/benchmarks">Review reference benchmarks</Link></p>
    <Button disabled={Boolean(busy)} onClick={() => void query.refetch()}>Refresh hosts</Button>
    {query.isLoading && <p role="status">Loading host certification…</p>}
    {query.isError && <p role="alert">Could not load live host state. Check administration access and whether the host-certification API is deployed.</p>}
    {message && <p role="status">{message}</p>}
    {authorized && <aside className="space-y-2 rounded border p-4">
      <h2 className="font-semibold">Continue measurements on {authorized.host}</h2>
      <p>Use the agent plan from that host’s existing enrollment; replace the example path below. Keep the same run ID when retrying an interrupted submission.</p>
      <code className="block break-all">sudo hypermesh-host qualify-host --run-id {authorized.run} --agent-plan /path/to/agent.json</code>
      <p>This authorizes measurements; it does not remotely execute them or reinstall the host.</p>
    </aside>}
    {query.data && <p className="text-sm">Observed {date(query.data.observed_at)}. Showing {query.data.hosts.length} hosts on this page.</p>}
    {query.data?.hosts.length === 0 && <p>No enrolled hosts in this network.</p>}
    <div className="grid gap-4 lg:grid-cols-2">{query.data?.hosts.map(host => {
      const models=(query.data.measurement_models??[]).filter(model=>model.class_id===host.class_id);
      const model=models.find(row=>row.catalog_id===selection[host.device_id])??models.find(row=>intents.attempts[host.device_id+":"+row.catalog_id])??models[0];
      const plan=host.active_plan;
      const recoverable=plan?.purpose==="lab-qualification-v1"&&intents.attempts[host.device_id+":"+plan.catalog_id]===plan.run_id;
      return <article className="space-y-3 rounded border p-4" key={host.device_id}>
      <h2 className="font-semibold">{host.host_name ?? "Unnamed host"}</h2>
      <p>{host.class_id} · {host.certificate_current ? "Current certificate" : `Not currently certified (${host.certification_state})`} · Selling: {host.sell_state}</p>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <dt>Certificate accepted</dt><dd>{date(host.certified_at)}</dd>
        <dt>Certificate expires</dt><dd>{date(host.certificate_expires_at)}</dd>
        <dt>Inventory matches certificate</dt><dd>{host.inventory_matches ? "Yes" : "No"}</dd>
        <dt>Heartbeat</dt><dd>{date(host.heartbeat_at)} ({host.heartbeat_fresh ? "fresh" : "stale or missing"})</dd>
        <dt>Benchmark review</dt><dd>{host.benchmark ? `${host.benchmark.decision} · ${host.benchmark.state} · ${host.benchmark.catalog_id}` : "No submitted benchmark for this host"}</dd>
      </dl>
      {host.benchmark?.decision === "approved" && host.benchmark.approved_at && <p>Benchmark approved {date(host.benchmark.approved_at)}. This approval alone does not issue a host certificate.</p>}
      {host.active_plan && <p className="break-all">Active {host.active_plan.purpose} run: {host.active_plan.run_id}, expires {date(host.active_plan.expires_at)}. Continue this existing run on the host.</p>}
      {host.latest_job && <p>Latest certification job: {host.latest_job.status}{host.latest_job.dispatch_reason ? ` — ${host.latest_job.dispatch_reason}` : ""}. {host.latest_job.status === "failed" && !host.latest_job.dispatch_reason ? "No detailed failure reason was retained for this job." : ""}</p>}
      <ul className="list-disc space-y-1 pl-5">{host.blockers.map(reason => <li key={reason}>{reason}</li>)}{host.measurement_blockers?.map(reason=><li key={reason}>Reference measurements: {reason}</li>)}</ul>
      {!host.heartbeat_fresh && <p>On the host, continue its existing installer session. A manual enrollment needs its original agent plan; do not reinstall or re-enroll it.</p>}
      {recoverable && <Button disabled={Boolean(busy)} onClick={()=>recover(host)}>Recover measurement continuation on {host.host_name??host.device_id}</Button>}
      {models.length>0 && <section className="space-y-2">
        <label className="block">Benchmark model for {host.host_name??host.device_id}
          <select className="ml-2 rounded border p-2" disabled={Boolean(busy)} value={model?.catalog_id??""} onChange={event=>setSelection(current=>({...current,[host.device_id]:event.target.value}))}>
            {models.map(row=><option key={row.catalog_id} value={row.catalog_id}>{row.catalog_id} · {row.context_tokens} tokens</option>)}
          </select>
        </label>
        {model && <details className="break-all"><summary>Model and runtime pins</summary><p>{model.source_ref}</p><p>{model.file_hash}</p><p>{model.image_digest}</p></details>}
        <Button disabled={!host.measurement_supported||!host.host_name||!model||Boolean(busy)} onClick={()=>model&&void authorize(host,model)}>Authorize measurements on {host.host_name??host.device_id}</Button>
      </section>}
      {models.length===0 && <p>No matching pinned model recipe is available for this host on this page. Configure the catalog before authorizing server-managed measurements; local measurement collection remains available.</p>}
      <Button disabled={!canRun || !host.request_supported || Boolean(busy)} onClick={() => void run(host)}>Run certification on {host.host_name ?? host.device_id}</Button>
      {!canRun && <p>Running a host certification window requires operator resolution access. Benchmark review uses program access.</p>}
      <p className="text-sm">This action never preempts an existing lease or enables selling. Local measurement reports must be submitted through a supported authenticated workflow before they can appear in benchmark review.</p>
    </article>;})}</div>
    <div className="flex gap-3">
      {cursor && <Button disabled={Boolean(busy)} onClick={() => setCursor(null)}>First page</Button>}
      {query.data?.next_cursor && <Button disabled={Boolean(busy)} onClick={() => setCursor(query.data!.next_cursor)}>More hosts</Button>}
    </div>
  </section>;
}
