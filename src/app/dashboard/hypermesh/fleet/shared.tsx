import type { ReactNode } from "react";
import { fleetError, type FleetTarget, type Measurement } from "./plane-api";

export const inputClass = "mt-1 w-full min-w-0 rounded-md border border-current/25 bg-transparent px-3 py-2 text-sm";
export const labelClass = "block text-sm font-medium";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={labelClass}>{label}{children}</label>;
}

export function Failure({ error }: { error: unknown }) {
  return error ? <p role="alert" className="text-sm font-medium">{fleetError(error)}</p> : null;
}

export function TargetList({ targets }: { targets: FleetTarget[] }) {
  if (!targets.length) return <p className="hm-muted">No hosts match this selection.</p>;
  return <ul className="max-h-56 divide-y divide-current/10 overflow-y-auto text-sm">
    {targets.map(target => <li key={target.device_id} className="grid gap-1 py-2 sm:grid-cols-[1fr_auto]">
      <span className="break-all font-medium">{target.host_name || target.device_id}</span>
      <span className="hm-muted">{target.class_id}</span>
      {target.reason && <span className="hm-muted sm:col-span-2">{reasonLabel(target.reason)}</span>}
    </li>)}
  </ul>;
}

const REASONS: Record<string, string> = {
  "model-blocked-by-leaser": "Blocked by the leaser’s model policy",
  "host-paused-or-busy": "Host is paused, busy, or awaiting readiness",
  "host-has-pending-work": "Host has other pending work",
  "host-scope-or-class-changed": "Host ownership or class changed",
  "unsupported-model-class": "Model revision does not target this class",
  "runtime-no-longer-authorized": "Runtime is no longer authorized",
  "catalog-quarantine": "Model is quarantined",
  "model-run-failed": "Model benchmark failed",
  "no-timed-benchmark-sample": "Run returned no timed sample",
  "benchmark-assignment-expired": "Assignment timed out",
  "software-request-pending": "Another software change is pending",
  "software-request-expired": "Software request expired",
  "retirement-awaits-reconciliation": "Retirement needs another attempt",
  "ownership-changed": "Host ownership changed",
  cancelled: "Cancelled",
};

export function reasonLabel(reason: string) {
  return REASONS[reason] ?? reason;
}

export function dateLabel(value: string) {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? value : time.toLocaleString();
}

export function Sample({ sample }: { sample: Measurement | null | undefined }) {
  if (!sample) return null;
  return <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
    {sample.prefill_tok_s != null && <div><dt className="hm-muted">Input</dt><dd>{sample.prefill_tok_s.toLocaleString()} tok/s</dd></div>}
    {sample.decode_tok_s != null && <div><dt className="hm-muted">Output</dt><dd>{sample.decode_tok_s.toLocaleString()} tok/s</dd></div>}
    {sample.sample_ms != null && <div><dt className="hm-muted">Sample</dt><dd>{sample.sample_ms.toLocaleString()} ms</dd></div>}
    {sample.measured_at && <div><dt className="hm-muted">Measured</dt><dd>{dateLabel(sample.measured_at)}</dd></div>}
  </dl>;
}
