"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/lib/tenant-context";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useCreateHypermeshLease, type HypermeshLease } from "@/hooks/use-hypermesh";
import { canStartRenterCheckout } from "@/app/dashboard/hypermesh/role";
import { LeaseAccountingEntry } from "@/app/dashboard/hypermesh/components/renter-panels";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { checkoutMayStart } from "@/lib/tenant-session";
import { hypermeshFetch, portalFetchStatus } from "@/lib/portal-fetch";
import { hashModel, uploadModel, type PrivateModel, type UploadGrant } from "@/lib/private-model-upload";

const API = "/api/v1/hypermesh/private-models";
type Profile = { id: string; class_id: string; architectures: string[]; configuration: { context_tokens: number } };
type Validation = { validation_id: string; profile_id: string; state: string; target: { class_id: string }; admission: { status: string; reason?: string } };
const createKeyFor = (tenant: string, model: Pick<PrivateModel, "name" | "license" | "files">) =>
  `hm-model-create:${JSON.stringify([tenant, model.files[0]?.sha256, model.name, model.license, model.files[0]?.name, model.files[0]?.size_bytes])}`;
const postRequest = <T,>(path: string, body?: object) => hypermeshFetch<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export function PrivateModelsPage() {
  const { tenantId } = useTenant();
  const currentTenant = useRef(tenantId);
  currentTenant.current = tenantId;
  const post = async <T,>(path: string, body?: object) => {
    const startedTenant = currentTenant.current;
    const result = await postRequest<T>(path, body);
    if (currentTenant.current !== startedTenant) throw new DOMException("Tenant changed", "AbortError");
    return result;
  };
  const { data: controls } = usePortalControls();
  const enabled = !!tenantId && canStartRenterCheckout(controls) && checkoutMayStart(getEdgeAuthSnapshot());
  const query = useQueryClient();
  const key = ["private-models", tenantId];
  const models = useQuery({ queryKey: key, enabled, queryFn: () => hypermeshFetch<PrivateModel[]>(API), refetchInterval: 5000 });
  const profiles = useQuery({ queryKey: ["private-profiles", tenantId], enabled, queryFn: () => hypermeshFetch<Profile[]>(API + "/runtime-profiles") });
  const [selected, setSelected] = useState("");
  const row = (models.data ?? []).find((model) => model.revision_id === selected);
  const validations = useQuery({ queryKey: ["private-validations", tenantId, selected], enabled: enabled && !!row && row.state === "sealed", refetchInterval: 5000,
    queryFn: () => hypermeshFetch<Validation[]>(`${API}/${selected}/validations`) });
  const createLease = useCreateHypermeshLease();
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const clearFile = () => { setFile(null); if (fileInput.current) fileInput.current.value = ""; };
  const [name, setName] = useState("");
  const [license, setLicense] = useState("MIT");
  const [profile, setProfile] = useState("");
  const [scope, setScope] = useState("");
  const [device, setDevice] = useState("");
  const [offer, setOffer] = useState<HypermeshLease | null>(null);
  const offerStorageKey = useRef("");
  const dropOffer = async () => {
    const storageKey = offerStorageKey.current;
    const remembered = offer ?? (storageKey && sessionStorage.getItem(storageKey) ? JSON.parse(sessionStorage.getItem(storageKey)!) as HypermeshLease : null);
    if (remembered) {
      let current: HypermeshLease | null = null;
      try { current = await hypermeshFetch<HypermeshLease>(`/api/v1/hypermesh/leases/${remembered.id}`); }
      catch (failure) {
        if (![404, 409].includes(portalFetchStatus(failure) ?? 0)) throw failure;
      }
      if (currentTenant.current !== tenantId) throw new DOMException("Tenant changed", "AbortError");
      if (current?.status === "offered") await post(`/api/v1/hypermesh/leases/${current.id}/close`);
      else if (current && !["ended", "refunded", "failed"].includes(current.status)) throw new Error("This lease has been paid. Manage it from lease transfer and startup status.");
    }
    if (storageKey) {
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem(storageKey + ":request");
    }
    offerStorageKey.current = "";
    setOffer(null); setAttached(false);
  };
  const [attached, setAttached] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { abort.current?.abort(); offerStorageKey.current = ""; setSelected(""); clearFile(); setOffer(null); setAttached(false); setStatus(""); setError(""); setProfile(""); setScope(""); setDevice(""); setBusy(false); }, [tenantId]);
  useEffect(() => () => abort.current?.abort(), []);
  const run = async (operation: () => Promise<void>) => {
    const startedTenant = tenantId;
    setBusy(true); setError("");
    try { await operation(); await query.invalidateQueries({ queryKey: key }); await query.invalidateQueries({ queryKey: ["private-validations", tenantId] }); }
    catch (failure) { if (currentTenant.current === startedTenant && !(failure instanceof DOMException && failure.name === "AbortError")) setError(failure instanceof Error ? failure.message : "The model operation failed."); }
    finally { if (currentTenant.current === startedTenant) setBusy(false); }
  };
  const upload = () => run(async () => {
    if (!file || !tenantId) return;
    if (row?.state !== "uploading" && !license.trim()) throw new Error("Enter the model license before uploading.");
    const declared = row?.state === "uploading" ? row.files[0] : undefined;
    // The manifest already names the file; a wrong selection is known before hashing it.
    if (declared && (declared.name !== file.name || declared.size_bytes !== file.size)) throw new Error("Reselect the exact file declared for this revision.");
    const controller = new AbortController(); abort.current = controller;
    const digest = await hashModel(file, controller.signal, (fraction) => setStatus(`Checking file ${Math.round(fraction * 100)}%`));
    const requestKey = createKeyFor(tenantId, row?.state === "uploading" ? row : { name: name || file.name, license, files: [{ name: file.name, size_bytes: file.size, sha256: digest }] });
    let revision = row;
    if (revision?.state === "uploading") {
      if (revision.files[0]?.sha256 !== digest) throw new Error("This file differs from the interrupted revision.");
    } else {
      const create = (requestId: string) => post<PrivateModel>(API, { request_id: requestId, name: name || file.name, license,
        files: [{ name: file.name, size_bytes: file.size, sha256: digest }] });
      const requestId = sessionStorage.getItem(requestKey) ?? crypto.randomUUID();
      sessionStorage.setItem(requestKey, requestId);
      revision = await create(requestId);
      if (!["uploading", "sealed"].includes(revision.state)) {
        // An earlier attempt ended (for example it expired). Its identity is
        // spent, so create the new revision now with the digest already computed.
        sessionStorage.removeItem(requestKey);
        const fresh = crypto.randomUUID();
        sessionStorage.setItem(requestKey, fresh);
        revision = await create(fresh);
      }
      controller.signal.throwIfAborted();
      setSelected(revision.revision_id);
      if (revision.state !== "uploading") {
        sessionStorage.removeItem(requestKey);
        if (revision.state === "sealed") {
          setStatus("Upload already complete. Waiting for antivirus and inspection.");
          clearFile();
          return;
        }
        throw new Error("The previous upload ended. Retry to create a new revision.");
      }
    }
    const path = `${API}/${revision.revision_id}`;
    await uploadModel(file, revision, tenantId, () => post<UploadGrant>(path + "/upload-grants"), controller.signal,
      (fraction) => setStatus(`Uploading ${Math.round(fraction * 100)}%`));
    await post(path + "/complete");
    sessionStorage.removeItem(requestKey);
    setStatus("Upload complete. Waiting for antivirus and inspection."); clearFile();
  });
  const validate = () => run(async () => {
    if (!tenantId || !selected || !profile) return;
    const requestKey = `hm-model-validation:${JSON.stringify([tenantId, selected, profile])}`;
    const requestId = sessionStorage.getItem(requestKey) ?? crypto.randomUUID();
    sessionStorage.setItem(requestKey, requestId);
    await post(`${API}/${selected}/validations`, { request_id: requestId, profile_id: profile });
    sessionStorage.removeItem(requestKey);
    setStatus("Lab validation requested. Successful results await human admission.");
  });
  const choice = validations.data?.find((item) => item.validation_id === scope && item.admission.status === "allowed");
  const hosts = useQuery({ queryKey: ["private-placement-hosts", tenantId, selected, scope], enabled: enabled && !!choice,
    refetchInterval: 5000, queryFn: () => hypermeshFetch<{ device_id: string; class_id: string; online: boolean; sell_state: string; public_label?: string }[]>(`${API}/${selected}/placement-hosts?validation_id=${scope}`) });
  useEffect(() => {
    if (!tenantId || !selected || offerStorageKey.current) return;
    const prefix = `hm-model-offer:${JSON.stringify([tenantId, selected]).slice(0, -1)},`;
    for (let index = 0; index < sessionStorage.length; index++) {
      const storedKey = sessionStorage.key(index);
      if (!storedKey?.startsWith(prefix) || storedKey.endsWith(":request")) continue;
      try {
        const saved = JSON.parse(sessionStorage.getItem(storedKey)!);
        if (saved?.id) {
          const target = JSON.parse(storedKey.slice("hm-model-offer:".length)) as string[];
          offerStorageKey.current = storedKey; setOffer(saved); setScope(target[2]); setDevice(target[3]); break;
        }
      } catch { /* Invalid storage is not a lease reference. */ }
    }
  }, [tenantId, selected]);
  const candidates = (hosts.data ?? []).filter((host) => choice && host.class_id === choice.target.class_id && host.online && host.sell_state === "selling");
  const lease = () => run(async () => {
    if (!row || !choice || !enabled || !device) return;
    // The offer is remembered per revision, runtime and host so a reload or a
    // failed attach reuses it instead of leaving another unpaid offer behind.
    const offerKey = `hm-model-offer:${JSON.stringify([tenantId, row.revision_id, choice.validation_id, device])}`;
    const saved = sessionStorage.getItem(offerKey);
    let next: HypermeshLease | null = null;
    const remembered = offer ?? (saved ? JSON.parse(saved) as HypermeshLease : null);
    if (remembered) {
      // The in-memory or stored offer may have been paid, ended or expired
      // since; only a lease that is still offered is reused.
      try {
        const current = await hypermeshFetch<HypermeshLease>(`/api/v1/hypermesh/leases/${remembered.id}`);
        if (current.status === "offered") next = current;
        else sessionStorage.removeItem(offerKey + ":request");
      } catch (failure) {
        if (![404, 409].includes(portalFetchStatus(failure) ?? 0)) throw failure;
      }
      if (!next) { sessionStorage.removeItem(offerKey); setOffer(null); }
    }
    const requestKey = offerKey + ":request";
    const requestId = sessionStorage.getItem(requestKey) ?? crypto.randomUUID();
    sessionStorage.setItem(requestKey, requestId);
    next ??= await createLease.mutateAsync({ request_id: requestId, kind: "p1_hardware",
      class_id: choice.target.class_id, device_id: device, purpose: "renter" });
    sessionStorage.setItem(offerKey, JSON.stringify(next));
    if (currentTenant.current !== tenantId) throw new DOMException("Tenant changed", "AbortError");
    offerStorageKey.current = offerKey;
    setOffer(next);
    try { await post(`${API}/${row.revision_id}/placements`, { validation_id: choice.validation_id, lease_id: next.id }); }
    catch (failure) {
      // A rejected offer is no longer usable; a transient failure keeps it for the retry.
      if ([404, 409].includes(portalFetchStatus(failure) ?? 0)) {
        // Withdraw the unpaid offer so it does not keep the host reserved.
        await post(`/api/v1/hypermesh/leases/${next.id}/close`);
        sessionStorage.removeItem(offerKey); sessionStorage.removeItem(requestKey); offerStorageKey.current = ""; setOffer(null);
      }
      throw failure;
    }
    setAttached(true); setStatus("Private model attached. View the lease accounting status.");
  });
  return <div className="space-y-6">
    <header><h1>Private models</h1><p>Upload a GGUF model, validate its runtime, and choose a compatible host. Models above 50 GB are v1+.</p></header>
    {!enabled ? <p>Sign in with an active renter grant and select a tenant. <Link href="/dashboard/hypermesh/enroll">Get started</Link></p> : <>
      <section className="hm-panel" aria-labelledby="upload-model"><h2 id="upload-model">Upload or resume</h2>
        <label>Model name<input value={name} maxLength={128} onChange={(event) => setName(event.target.value)} disabled={busy} /></label>
        <label>License<input value={license} maxLength={64} onChange={(event) => setLicense(event.target.value)} disabled={busy} /></label>
        <label>GGUF file<input ref={fileInput} type="file" accept=".gguf" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
        <button className="hm-btn" disabled={busy || !file || (row?.state !== "uploading" && !license.trim())} onClick={upload}>{row?.state === "uploading" ? "Resume selected revision" : "Upload new revision"}</button>
        {busy && <button onClick={() => abort.current?.abort()}>Pause upload</button>}
        <p role="status">{status}</p>
      </section>
      {models.error && <p role="alert">{models.error.message}</p>}
      <section className="hm-panel"><h2>Your revisions</h2>
        <select aria-label="Private revision" value={selected} disabled={busy || attached} onChange={(event) => { const value = event.target.value; void run(async () => { await dropOffer(); setSelected(value); setProfile(""); setScope(""); setDevice(""); }); }}>
          <option value="">Choose a revision</option>{models.data?.map((model) => <option key={model.revision_id} value={model.revision_id}>{model.name} — {model.state}</option>)}
        </select>
        {row && <><p>Upload: {row.state} · Antivirus: {row.scan_status} · Inspection: {row.inspection?.status ?? "waiting"}</p>
          {row.inspection?.reason && <p>{row.inspection.reason}</p>}
          {row.inspection?.architecture && <p>{row.inspection.architecture} · {row.inspection.interfaces?.join(", ")} · Context {row.inspection.context_length ?? "unknown"}</p>}
          {row.retain_until && <p>Retained until {new Date(row.retain_until).toLocaleDateString()}{row.retention_hold ? " · Preservation hold" : ""}</p>}
          {!['revoked','deleting','deleted'].includes(row.state) && <button disabled={busy} onClick={() => run(async () => { await dropOffer(); await post(`${API}/${selected}/revoke`, { reason: "Owner revoked from model manager" }); sessionStorage.removeItem(createKeyFor(tenantId ?? "", row)); setStatus("Revision revoked. Active workloads are being stopped."); })}>Revoke revision</button>}
          {!['deleting','deleted'].includes(row.state) && <button disabled={busy} onClick={() => run(async () => { await dropOffer(); await post(`${API}/${selected}/delete`, { reason: "Owner requested deletion from model manager" }); sessionStorage.removeItem(createKeyFor(tenantId ?? "", row)); setStatus("Deletion requested. Retention and runtime cleanup apply."); })}>Request deletion</button>}
        </>}
      </section>
      {row?.state === "sealed" && row.scan_status === "clean" && row.inspection?.status === "detected" && <section className="hm-panel"><h2>Runtime validation</h2>
        <label>Runtime profile<select value={profile} disabled={busy || attached} onChange={(event) => setProfile(event.target.value)}><option value="">Choose a runtime</option>
          {profiles.data?.filter((item) => item.architectures.includes(row.inspection?.architecture ?? "") && typeof row.inspection?.context_length === "number" && row.inspection.context_length >= item.configuration.context_tokens).map((item) => <option key={item.id} value={item.id}>{item.id} · {item.class_id} · {item.configuration.context_tokens} context</option>)}
        </select></label>
        <button disabled={busy || !profile || attached} onClick={validate}>Validate runtime</button>
        {validations.error && <p role="alert">{validations.error.message}</p>}
        <ul>{validations.data?.map((item) => <li key={item.validation_id}>{item.profile_id}: {item.state} · Admission: {item.admission.status}</li>)}</ul>
        <label>Approved runtime<select aria-label="Approved runtime" disabled={busy || attached} value={scope} onChange={(event) => { const value = event.target.value; void run(async () => { if (value !== scope) { await dropOffer(); setScope(value); setDevice(""); } }); }}><option value="">Choose an admitted runtime</option>
          {validations.data?.filter((item) => item.state === "reported" && item.admission.status === "allowed").map((item) => <option key={item.validation_id} value={item.validation_id}>{item.profile_id}</option>)}
        </select></label>
        {choice && <><label>Selected host<select aria-label="Selected host" value={device} disabled={busy || attached} onChange={(event) => { const value = event.target.value; void run(async () => { if (value !== device) await dropOffer(); setDevice(value); }); }}><option value="">Choose a host</option>{candidates.map((host) => <option key={host.device_id} value={host.device_id}>{host.public_label ?? host.device_id}</option>)}</select></label>
          {!candidates.length && <p>No compatible online hosts are available.</p>}
          <button className="hm-btn" disabled={busy || !device || attached || !enabled} onClick={lease}>Attach model and open checkout</button>
        </>}
      </section>}
      {offer && <button disabled={busy} onClick={() => run(dropOffer)}>Withdraw unpaid offer</button>}
      {offer && attached && !choice && <p>Admission is no longer available. Withdraw the unpaid offer to choose another target.</p>}
      {attached && offer && choice && row?.state === "sealed" && <LeaseAccountingEntry lease={offer} />}
      {error && <p role="alert">{error}</p>}
      {offer ? <Link href={`/dashboard/hypermesh/renter/leases/${encodeURIComponent(offer.id)}`}>Lease transfer and startup status</Link> : <Link href="/dashboard/hypermesh/renter/access">Rental connection instructions</Link>}
    </>}
  </div>;
}
