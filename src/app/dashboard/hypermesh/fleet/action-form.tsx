"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import type { HostStatus } from "@/hooks/use-hypermesh";
import { portalFetchStatus } from "@/lib/portal-fetch";
import {
  ACTION_LABEL, BENCHMARK_CLASSES, DIGEST, ID, UUID,
  type ActionDraft, type ActionState, type Bundle, type FleetAction, type FleetApi, type FleetRole, type ModelRow,
} from "./plane-api";
import { Failure, Field, inputClass, labelClass, TargetList } from "./shared";

type PreviewRequest = { draft: ActionDraft; id: string };
const OPTIONS: Record<FleetRole, FleetAction["kind"][]> = {
  admin: ["benchmark", "pause", "software"],
  leaser: ["model-block", "pause", "software", "retire"],
};

export function ActionForm({ api, role, models, hosts, preset, applied, named }: {
  api: FleetApi;
  role: FleetRole;
  models: ModelRow[];
  hosts: HostStatus[];
  preset?: ActionDraft;
  applied: (value: ActionState) => void;
  named: (names: Record<string, string>) => void;
}) {
  const [kind, setKind] = useState<FleetAction["kind"]>(preset?.action.kind ?? OPTIONS[role][0]);
  const initialClass = preset?.selector && "class_id" in preset.selector ? preset.selector.class_id : "";
  const initialIds = preset?.selector && "device_ids" in preset.selector ? preset.selector.device_ids : [];
  const [mode, setMode] = useState(initialClass || (role === "admin" && !initialIds.length) ? "class" : "hosts");
  const [classId, setClassId] = useState(initialClass);
  const [ids, setIds] = useState(initialIds);
  const [deviceText, setDeviceText] = useState(initialIds.join("\n"));
  const [revision, setRevision] = useState(preset?.action.kind === "benchmark" ? preset.action.revision_id : "");
  const [bundle, setBundle] = useState<Bundle | "">(preset?.action.kind === "benchmark" ? preset.action.bundle : "");
  const [interval, setInterval] = useState("");
  const [model, setModel] = useState("");
  const [held, setHeld] = useState(true);
  const [blocked, setBlocked] = useState(true);
  const [software, setSoftware] = useState<"update" | "revert">("update");
  const [expected, setExpected] = useState("");
  const [target, setTarget] = useState("");
  const [expires, setExpires] = useState("2");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useMutation({
    mutationFn: async ({ draft, id }: PreviewRequest) => ({
      draft, id, result: await api.preview(role, draft),
    }),
    onSuccess: ({ result }) => named(Object.fromEntries(result.targets.map(target => [
      target.device_id, target.host_name || target.device_id,
    ]))),
  });
  const submit = useMutation({
    mutationFn: (plan: NonNullable<typeof preview.data>) => api.apply(role, {
      ...plan.draft, request_id: plan.id, target_digest: plan.result.target_digest,
    }),
    onSuccess: value => {
      setConfirmed(false);
      preview.reset();
      applied(value);
    },
    onError: err => {
      if (portalFetchStatus(err) === 409) {
        setConfirmed(false);
        preview.reset();
      }
    },
  });
  const pending = preview.isPending || submit.isPending;
  const active = models.find(row => row.request_id === revision)?.terms;
  const classes = Array.from(new Set(role === "admin"
    ? [...(active?.classes ?? BENCHMARK_CLASSES)]
    : hosts.map(host => host.class_id))).sort((a, b) => a.localeCompare(b));

  function resetPreview() {
    setConfirmed(false);
    setError(null);
    preview.reset();
    submit.reset();
  }

  function draftAction(): FleetAction | string {
    switch (kind) {
      case "benchmark": {
        if (!revision || !bundle || (active && !active.bundles.includes(bundle))) return "Select a model revision and one of its benchmark bundles.";
        const hours = Number(interval);
        if (interval && (!Number.isInteger(hours) || hours < 1 || hours > 2160)) return "Enter a repeat interval between 1 and 2160 hours.";
        return { kind, revision_id: revision, bundle, ...(interval ? { interval_seconds: hours * 3600 } : {}) };
      }
      case "pause": return { kind, held };
      case "model-block": return ID.test(model.trim()) ? { kind, model_id: model.trim(), blocked } : "Enter a valid benchmark model ID.";
      case "retire": return { kind };
      case "software": {
        const hours = Number(expires);
        if (!DIGEST.test(expected.trim()) || !DIGEST.test(target.trim())) return "Enter both 64-character binary SHA-256 hashes.";
        if (expected.trim() === target.trim()) return "The target binary must differ from the installed binary.";
        if (!Number.isInteger(hours) || hours < 1 || hours > 24) return "Choose an expiry from 1 to 24 hours.";
        return { kind, command: {
          action: software, expected_sha256: expected.trim(), target_sha256: target.trim(),
          expires_at: new Date(Date.now() + hours * 3600 * 1000).toISOString(),
        } };
      }
    }
  }

  function review() {
    setConfirmed(false);
    preview.reset();
    submit.reset();
    const selected = role === "admin" ? deviceText.split(/[\s,]+/).filter(Boolean) : ids;
    if (mode === "class" && !ID.test(classId.trim())) {
      setError("Select or enter a valid class ID.");
      return;
    }
    if (mode === "hosts" && (!selected.length || selected.length > 100 || !selected.every(id => UUID.test(id))
      || new Set(selected.map(id => id.toLowerCase())).size !== selected.length)) {
      setError("Choose between 1 and 100 unique host IDs.");
      return;
    }
    const action = draftAction();
    if (typeof action === "string") {
      setError(action);
      return;
    }
    setError(null);
    preview.mutate({ id: crypto.randomUUID(), draft: {
      selector: mode === "class" ? { class_id: classId.trim() } : { device_ids: selected },
      action,
    } });
  }

  const plan = preview.data;
  return <section className="hm-panel space-y-4" aria-labelledby="fleet-action-heading">
    <header>
      <h2 id="fleet-action-heading">New fleet action</h2>
      <p className="hm-muted text-sm">Plane resolves the exact host list before you confirm.</p>
    </header>
    <form noValidate className="space-y-4" onSubmit={event => { event.preventDefault(); if (!pending) review(); }}>
      <fieldset disabled={pending} className="space-y-3" onChange={resetPreview}>
        <Field label="Action">
          <select className={inputClass} value={kind} onChange={event => setKind(event.target.value as FleetAction["kind"])}>
            {OPTIONS[role].map(value => <option key={value} value={value}>{ACTION_LABEL[value]}</option>)}
          </select>
        </Field>
        <Field label="Target type">
          <select className={inputClass} value={mode} onChange={event => setMode(event.target.value)}>
            <option value="class">{role === "leaser" ? "My hosts in a class" : "Hardware class"}</option>
            <option value="hosts">{role === "leaser" ? "My selected hosts" : "Explicit host IDs"}</option>
          </select>
        </Field>
        {mode === "class" && (role === "admin" ? <Field label="Hardware class ID">
          <input className={inputClass} value={classId} onChange={event => setClassId(event.target.value)} list="fleet-classes" maxLength={64} />
          <datalist id="fleet-classes">{classes.map(value => <option key={value} value={value} />)}</datalist>
        </Field> : <Field label="Hardware class">
          <select className={inputClass} value={classId} onChange={event => setClassId(event.target.value)}>
            <option value="">Select a class</option>
            {classes.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>)}
        {mode === "hosts" && (role === "admin" ? <Field label="Host IDs">
          <textarea className={inputClass} rows={3} value={deviceText} onChange={event => setDeviceText(event.target.value)} placeholder="One UUID per line" maxLength={3900} />
        </Field> : <fieldset className="max-h-48 space-y-1 overflow-y-auto">
          <legend className={labelClass}>Owned hosts</legend>
          {hosts.length === 0 && <p className="hm-muted text-sm">No eligible hosts in your fleet.</p>}
          {hosts.map(host => <label key={host.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={ids.includes(host.id)} onChange={() => setIds(previous =>
              previous.includes(host.id) ? previous.filter(id => id !== host.id) : [...previous, host.id])} />
            {host.host_name || host.serial} <span className="hm-muted">· {host.class_id}</span>
          </label>)}
        </fieldset>)}
        {kind === "benchmark" && <>
          <Field label="Model revision"><select className={inputClass} value={revision} onChange={event => {
            setRevision(event.target.value);
            setBundle("");
          }}>
            <option value="">Select a revision</option>
            {models.map(row => <option key={row.request_id} value={row.request_id}>{row.terms.title} · {row.request_id.slice(0, 8)}</option>)}
          </select></Field>
          <Field label="Benchmark bundle"><select className={inputClass} value={bundle} onChange={event => setBundle(event.target.value as Bundle)}>
            <option value="">Select a bundle</option>
            {(active?.bundles ?? (bundle ? [bundle] : [])).map(value => <option key={value} value={value}>{value}</option>)}
          </select></Field>
          <Field label="Repeat every (hours)"><input className={inputClass} type="number" min={1} max={2160} value={interval} onChange={event => setInterval(event.target.value)} placeholder="Leave blank for one run" /></Field>
        </>}
        {kind === "pause" && <Field label="Selling hold"><select className={inputClass} value={String(held)} onChange={event => setHeld(event.target.value === "true")}>
          <option value="true">Pause selling</option><option value="false">Clear my selling hold</option>
        </select></Field>}
        {kind === "model-block" && <>
          <Field label="Model ID"><input className={inputClass} value={model} maxLength={64} onChange={event => setModel(event.target.value)} /></Field>
          <Field label="Model policy"><select className={inputClass} value={String(blocked)} onChange={event => setBlocked(event.target.value === "true")}>
            <option value="true">Block model</option><option value="false">Remove model block</option>
          </select></Field>
        </>}
        {kind === "software" && <>
          <Field label="Software change"><select className={inputClass} value={software} onChange={event => setSoftware(event.target.value as "update" | "revert")}>
            <option value="update">Update</option><option value="revert">Revert</option>
          </select></Field>
          <Field label="Installed binary SHA-256"><input className={inputClass} value={expected} maxLength={64} onChange={event => setExpected(event.target.value)} /></Field>
          <Field label="Target binary SHA-256"><input className={inputClass} value={target} maxLength={64} onChange={event => setTarget(event.target.value)} /></Field>
          <Field label="Request expires after (hours)"><input className={inputClass} type="number" min={1} max={24} value={expires} onChange={event => setExpires(event.target.value)} /></Field>
        </>}
      </fieldset>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <Failure error={preview.error || submit.error} />
      <button className="hm-btn" type="submit" disabled={pending}>{preview.isPending ? "Resolving targets…" : "Preview targets"}</button>
      {plan && <section aria-label="Target preview" className="space-y-3 border-t border-current/20 pt-3">
        <h3>{plan.result.targets.length} {plan.result.targets.length === 1 ? "host" : "hosts"} in preview</h3>
        <TargetList targets={plan.result.targets} />
        {plan.result.targets.length > 0 && <>
          {kind === "retire" && <p className="text-sm font-medium">Retirement revokes host access. Restoring the host requires a new enrollment.</p>}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={confirmed} disabled={pending} onChange={event => setConfirmed(event.target.checked)} />
            {kind === "retire" ? "I confirm retirement of these hosts." : "I confirm this action for the hosts shown."}
          </label>
          <button type="button" className={kind === "retire" ? "hm-btn hm-btn-danger" : "hm-btn"}
            disabled={!confirmed || pending} onClick={() => { if (confirmed && !pending) submit.mutate(plan); }}>
            {submit.isPending ? "Applying…" : kind === "retire" ? "Retire selected hosts" : "Apply action"}
          </button>
        </>}
      </section>}
      {submit.isSuccess && <p role="status">Action recorded in Plane.</p>}
    </form>
  </section>;
}
