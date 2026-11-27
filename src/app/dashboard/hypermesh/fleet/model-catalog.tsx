"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { BENCHMARK_CLASSES, BUNDLES, modelValidation, type Bundle, type FleetApi, type ModelRevision, type ModelRow } from "./plane-api";
import { Failure, Field, inputClass, labelClass, TargetList } from "./shared";

const blank = (): ModelRevision => ({
  revision_id: "", model_id: "", title: "", file_hash: "", source_ref: "",
  size_bytes: 0, context_tokens: 4096, runtime: "nvidia", runtime_image: "",
  classes: [], bundles: ["pack-v1"],
});

export function ModelCatalog({ api, rows, saved }: { api: FleetApi; rows: ModelRow[]; saved: (revision: ModelRevision) => void }) {
  const [draft, setDraft] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState("");
  const preview = useMutation({ mutationFn: api.previewModel });
  const save = useMutation({
    mutationFn: api.saveModel,
    onSuccess: row => {
      saved(row.terms);
      preview.reset();
      setDraft(blank());
      setEditing("");
    },
  });
  const result = preview.data;
  const pending = preview.isPending || save.isPending;

  function revise(value: ModelRevision) {
    setDraft(value);
    setError(null);
    preview.reset();
    save.reset();
  }

  function set<K extends keyof ModelRevision>(field: K, value: ModelRevision[K]) {
    revise({ ...draft, [field]: value });
  }

  function toggle<T extends string>(values: readonly T[], item: T): T[] {
    return values.includes(item) ? values.filter(value => value !== item) : [...values, item];
  }

  return <section className="hm-panel space-y-4" aria-labelledby="fleet-catalog-heading">
    <header>
      <h2 id="fleet-catalog-heading">Benchmark catalog</h2>
      <p className="hm-muted text-sm">A saved revision keeps the model, runtime, and bundles used by existing plans.</p>
    </header>
    <form className="space-y-4" noValidate onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      const normalized = {
        ...draft, revision_id: crypto.randomUUID(),
        model_id: draft.model_id.trim(), title: draft.title.trim(),
        file_hash: draft.file_hash.trim(), source_ref: draft.source_ref.trim(),
        runtime_image: draft.runtime_image.trim(),
      };
      const invalid = modelValidation(normalized);
      setError(invalid);
      if (!invalid) {
        save.reset();
        preview.mutate(normalized);
      }
    }}>
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Start from a saved revision">
          <select className={inputClass} value={editing} onChange={event => {
            setEditing(event.target.value);
            const previous = rows.find(row => row.request_id === event.target.value)?.terms;
            revise(previous ? { ...previous, revision_id: "" } : blank());
          }}>
            <option value="">New model</option>
            {rows.map(row => <option key={row.request_id} value={row.request_id}>{row.terms.title} · {row.request_id.slice(0, 8)}</option>)}
          </select>
        </Field></div>
        <Field label="Model ID"><input className={inputClass} maxLength={64} value={draft.model_id} onChange={event => set("model_id", event.target.value)} /></Field>
        <Field label="Model name"><input className={inputClass} maxLength={128} value={draft.title} onChange={event => set("title", event.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Immutable GGUF source"><input className={inputClass} placeholder="repository@commit/model.gguf" value={draft.source_ref} maxLength={1024} onChange={event => set("source_ref", event.target.value)} /></Field></div>
        <div className="sm:col-span-2"><Field label="Model SHA-256"><input className={inputClass} placeholder="sha256:…" value={draft.file_hash} maxLength={71} onChange={event => set("file_hash", event.target.value)} /></Field></div>
        <Field label="Size in bytes"><input className={inputClass} type="number" min={1} value={draft.size_bytes || ""} onChange={event => set("size_bytes", Number(event.target.value))} /></Field>
        <Field label="Context tokens"><input className={inputClass} type="number" min={512} max={131072} value={draft.context_tokens || ""} onChange={event => set("context_tokens", Number(event.target.value))} /></Field>
        <div className="sm:col-span-2"><Field label="NVIDIA runtime image"><input className={inputClass} placeholder="registry/repository:channel" value={draft.runtime_image} maxLength={256} onChange={event => set("runtime_image", event.target.value)} /></Field></div>
        <fieldset className="space-y-1">
          <legend className={labelClass}>Target classes</legend>
          {BENCHMARK_CLASSES.map(value => <label key={value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.classes.includes(value)} onChange={() => set("classes", toggle(draft.classes, value))} />{value}
          </label>)}
        </fieldset>
        <fieldset className="space-y-1">
          <legend className={labelClass}>Benchmark bundles</legend>
          {BUNDLES.map((value: Bundle) => <label key={value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.bundles.includes(value)} onChange={() => set("bundles", toggle(draft.bundles, value))} />{value}
          </label>)}
        </fieldset>
      </fieldset>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <Failure error={preview.error || save.error} />
      <button type="submit" className="hm-btn" disabled={pending}>{preview.isPending ? "Validating…" : "Preview model"}</button>
      {result && <section aria-label="Model preview" className="space-y-3 border-t border-current/20 pt-3">
        <h3>Affected hosts for {result.model.title}</h3>
        {Object.entries(result.affected_hosts).map(([group, hosts]) => <div key={group}>
          <h4 className="text-sm font-medium">{group} · {hosts.length} {hosts.length === 1 ? "host" : "hosts"}</h4>
          <TargetList targets={hosts} />
        </div>)}
        <button type="button" className="hm-btn" disabled={pending} onClick={() => save.mutate(result.model)}>
          {save.isPending ? "Saving…" : "Save model revision"}
        </button>
      </section>}
      {save.isSuccess && <p role="status">Model revision saved.</p>}
    </form>
  </section>;
}
