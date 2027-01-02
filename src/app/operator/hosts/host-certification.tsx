"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { certificationAccount, certificationScope } from "@/lib/operator/certification-intents";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { hypermeshFetch, portalFetchStatus } from "@/lib/portal-fetch";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { useTenant } from "@/lib/tenant-context";

type CertificationLimits = {
  decode_lower_tolerance: number;
  max_relative_spread: number;
  thermal_slack_c: number;
};

type EditableLimits = Partial<CertificationLimits & { decode_upper_tolerance: number }>;
type ThresholdMetric = keyof EditableLimits;
type ThresholdSuggestion = {
  status: "insufficient_coverage" | "advisory";
  run_count: number;
  host_count: number;
  repeated_host_count: number;
  changes: Partial<Record<ThresholdMetric, { active: number; suggested: number }>>;
  replay: { pass_to_fail: number; fail_to_pass: number } | null;
};

type BenchmarkSeries = {
  protocol: "sustained-decode-v3";
  shape_signature: string;
  catalog_id: string;
  runtime_image?: string | null;
  runtime_image_sha256?: string | null;
  context_tokens: number;
  measurement_summary: { sample_count: number; median_tok_s: number; spread_tok_s: number };
  class_reference: { revision: string; decode_tok_s: number } | null;
  current_limits?: CertificationLimits;
  suggestion?: ThresholdSuggestion;
  profile_key?: string | null;
  assigned_limits?: (CertificationLimits & { revision: string; source: string }) | null;
};

type NativeCalibration = {
  protocol: "metal-llama-bench-depth-v1" | "vulkan-llama-bench-depth-v1";
  profile_key: string;
  profile: { catalog_id: string; context_tokens: number; hardware_shape_signature: string };
  reference_rate: number;
  sample_count: number;
  min_tok_s: number;
  median_tok_s: number;
  max_tok_s: number;
  assigned_limits: EditableLimits & { revision: string; source: string };
  suggestion?: ThresholdSuggestion;
};

type CertificationHistoryEntry = {
  job_id: string;
  protocol: string | null;
  catalog_id: string | null;
  status: string;
  completed_at: string | null;
  coverage: "pending" | "incompatible_environment" | "stale" | "current_environment";
};

type CertificationHost = {
  device_id: string;
  host_name: string | null;
  class_id: string;
  certification_state: string;
  certificate_current: boolean;
  certified_at: string | null;
  certificate_expires_at: string | null;
  heartbeat_fresh: boolean;
  sell_state: string;
  recent_certification_jobs?: CertificationHistoryEntry[];
  latest_job?: {
    status: string;
    completed_at: string | null;
    series_calibration?: BenchmarkSeries | null;
    native_calibration?: NativeCalibration | null;
  } | null;
};

type Page = {
  hosts: CertificationHost[];
  fleet_counts?: { selling: number; offline: number; paused: number };
  next_cursor: string | null;
};

const root = "/api/v1/hypermesh/host-qualification/hosts";
const rate = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 });
const date = (value: string | null) => value ? new Date(value).toLocaleString() : "Not recorded";

export function HostCertification() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  const { data: session } = useSession();
  const accountId = certificationAccount(session);
  return <HostCertificationPage key={certificationScope(tenantId, accountId)} accountId={accountId} tenantId={tenantId} enabled={enabled} />;
}

export function HostCertificationPage({ tenantId, enabled, accountId }: { tenantId: string | null; enabled: boolean; accountId?: string | null }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["host-certification-admin", tenantId, accountId, cursor],
    enabled: enabled && Boolean(tenantId),
    queryFn: () => hypermeshFetch<Page>(root + (cursor ? `?after=${encodeURIComponent(cursor)}` : "")),
    refetchInterval: 30_000,
  });
  const counts = query.data?.fleet_counts;

  return <section className="space-y-5">
    <h1 className="text-xl font-semibold">Host certifications</h1>
    <Link className="underline" href="/operator/benchmarks">Review certification shapes</Link>
    {counts && <dl className="grid grid-cols-3 gap-4" aria-label="Fleet status">
      <div><dt>Selling</dt><dd>{counts.selling}</dd></div>
      <div><dt>Offline</dt><dd>{counts.offline}</dd></div>
      <div><dt>Paused</dt><dd>{counts.paused}</dd></div>
    </dl>}
    {query.isLoading && <p role="status">Loading host certifications…</p>}
    {query.isError && <p role="alert">Could not load host certifications.</p>}
    {query.data?.hosts.length === 0 && <p>No enrolled hosts in this network.</p>}
    <ul className="divide-y">{query.data?.hosts.map(host =>
      <li className="space-y-2 py-3" key={host.device_id}>
        <h2 className="font-semibold">{host.host_name ?? host.device_id}</h2>
        <p>{host.class_id} · {!host.heartbeat_fresh ? "Offline" : host.sell_state === "selling" ? "Selling" : "Paused"}</p>
        <p>{host.certificate_current ? "Current certificate" : `Certification ${host.certification_state}`}</p>
        <p className="text-sm">Accepted {date(host.certified_at)} · Expires {date(host.certificate_expires_at)}</p>
        <HostBenchmark job={host.latest_job} tenantId={tenantId} />
        {host.recent_certification_jobs && <CertificationHistory entries={host.recent_certification_jobs} />}
      </li>
    )}</ul>
    <div className="flex gap-3">
      <Button disabled={query.isFetching || !enabled || !tenantId} onClick={() => void query.refetch()}>Refresh hosts</Button>
      {cursor && <Button onClick={() => setCursor(null)}>First page</Button>}
      {query.data?.next_cursor && <Button onClick={() => setCursor(query.data!.next_cursor)}>More hosts</Button>}
    </div>
  </section>;
}

const coverageLabels: Record<CertificationHistoryEntry["coverage"], string> = {
  pending: "Measurement pending",
  incompatible_environment: "Previous host environment",
  stale: "Outside the calibration window",
  current_environment: "Current host environment",
};

function CertificationHistory({ entries }: { entries: CertificationHistoryEntry[] }) {
  if (!entries.length) return <p className="text-sm">No certification jobs recorded for this host.</p>;
  return <details className="rounded border p-3 text-sm">
    <summary className="cursor-pointer font-medium">Recent certification jobs</summary>
    <ul className="divide-y">
      {entries.map((entry) => <li className="py-2" key={entry.job_id}>
        <p>{entry.protocol ?? "Certification"} · {entry.status} · {coverageLabels[entry.coverage]}</p>
        <p>{entry.catalog_id && `${entry.catalog_id} · `}{date(entry.completed_at)}</p>
      </li>)}
    </ul>
  </details>;
}

function HostBenchmark({ job, tenantId }: { job: CertificationHost["latest_job"]; tenantId: string | null }) {
  const series = job?.series_calibration;
  if (job?.native_calibration) return <NativeBenchmark calibration={job.native_calibration}
    status={job.status} tenantId={tenantId} />;
  if (!job || !series || series.protocol !== "sustained-decode-v3") {
    return <p className="text-sm">No current v3 benchmark series reported.</p>;
  }

  const { measurement_summary: measurement, class_reference: reference, assigned_limits: assigned } = series;
  const limits = assigned ?? series.current_limits;
  return <details className="rounded border p-3">
    <summary className="cursor-pointer font-medium">
      v3 benchmark · {job.status} · {rate.format(measurement.median_tok_s)} tok/s median
    </summary>
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt>Completed</dt><dd>{date(job.completed_at)}</dd>
      <dt>Workload</dt><dd>{series.catalog_id} · {series.context_tokens.toLocaleString()} context tokens</dd>
      <dt>Shape signature</dt><dd className="break-all font-mono">{series.shape_signature}</dd>
      <dt>Runtime image</dt><dd className="break-all font-mono">{series.runtime_image?.trim() || "Tag not reported"}</dd>
      {series.runtime_image_sha256?.trim() && <>
        <dt>Observed digest</dt><dd className="break-all font-mono">{series.runtime_image_sha256}</dd>
      </>}
      <dt>Samples</dt><dd>{measurement.sample_count}</dd>
      <dt>Spread</dt><dd>{rate.format(measurement.spread_tok_s)} tok/s</dd>
      <dt>Class reference</dt><dd>{reference ? <>{rate.format(reference.decode_tok_s)} tok/s <code className="break-all">{reference.revision}</code></> :
        "No matched reference reported"}</dd>
    </dl>
    {limits && <div className="mt-3 border-t pt-2">
      <p className="text-sm font-medium">
        {assigned ? "Certification limits at assignment" : "Current certification limits"}
      </p>
      {assigned && <p className="text-sm">Policy {assigned.revision} · {assigned.source}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt>Decode</dt><dd>At least {percent.format(1 - limits.decode_lower_tolerance)} of the class reference</dd>
        <dt>Spread</dt><dd>At most {percent.format(limits.max_relative_spread)} of the series median</dd>
        <dt>Thermal slack</dt><dd>Up to {rate.format(limits.thermal_slack_c)} °C above the reference when both temperatures are reported</dd>
      </dl>
    </div>}
    {series.suggestion ? <SuggestedLimits suggestion={series.suggestion} />
      : <p className="mt-2 text-sm">Calibration is collecting comparable runs.</p>}
    {tenantId && series.profile_key && <ToleranceEditor
      key={series.profile_key} profile={series.profile_key} tenantId={tenantId} />}
  </details>;
}

function NativeBenchmark({ calibration, status, tenantId }: {
  calibration: NativeCalibration; status: string; tenantId: string | null;
}) {
  const { profile, assigned_limits: assigned } = calibration;
  const title = calibration.protocol === "metal-llama-bench-depth-v1" ? "Metal" : "Vulkan";
  return <details className="rounded border p-3">
    <summary className="cursor-pointer font-medium">
      {title} benchmark · {status} · {rate.format(calibration.median_tok_s)} tok/s median
    </summary>
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt>Workload</dt><dd>{profile.catalog_id} · {profile.context_tokens.toLocaleString()} context tokens</dd>
      <dt>Shape signature</dt><dd className="break-all font-mono">{profile.hardware_shape_signature}</dd>
      <dt>Samples</dt><dd>{calibration.sample_count} · {rate.format(calibration.min_tok_s)}–{rate.format(calibration.max_tok_s)} tok/s</dd>
      <dt>Class reference</dt><dd>{rate.format(calibration.reference_rate)} tok/s</dd>
      <dt>Assigned policy</dt><dd>{assigned.revision} · {assigned.source}</dd>
      <dt>Decode band</dt><dd>{percent.format(1 - (assigned.decode_lower_tolerance ?? 0))}–{percent.format(1 + (assigned.decode_upper_tolerance ?? 0))} of the class reference</dd>
    </dl>
    {calibration.suggestion ? <SuggestedLimits suggestion={calibration.suggestion} native />
      : <p className="mt-2 text-sm">Calibration is collecting comparable runs.</p>}
    {tenantId && <ToleranceEditor key={calibration.profile_key} profile={calibration.profile_key} tenantId={tenantId} />}
  </details>;
}

const thresholdLabels: Record<ThresholdMetric, string> = {
  decode_lower_tolerance: "Decode tolerance",
  decode_upper_tolerance: "Upper decode tolerance",
  max_relative_spread: "Maximum spread",
  thermal_slack_c: "Thermal slack",
};

function SuggestedLimits({ suggestion, native = false }: { suggestion: ThresholdSuggestion; native?: boolean }) {
  const keys: ThresholdMetric[] = native
    ? ["decode_lower_tolerance", "decode_upper_tolerance"]
    : ["decode_lower_tolerance", "max_relative_spread", "thermal_slack_c"];
  return <div className="mt-3 border-t pt-2 text-sm">
    <p className="font-medium">Threshold suggestions</p>
    <p>{suggestion.run_count} comparable runs · {suggestion.host_count} hosts · {suggestion.repeated_host_count} hosts with repeated runs</p>
    {suggestion.status === "insufficient_coverage" ? <p>Insufficient independent host coverage.</p> : <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {keys.map((key) => {
          const change = suggestion.changes[key];
          const format = (value: number) => key === "thermal_slack_c" ? `${rate.format(value)} °C` : percent.format(value);
          return <div className="contents" key={key}>
            <dt>{thresholdLabels[key]}</dt>
            <dd>{change ? `${format(change.active)} → ${format(change.suggested)}` : "Insufficient measurements"}</dd>
          </div>;
        })}
      </dl>
      {suggestion.replay && <p>Replay · {suggestion.replay.pass_to_fail} pass to fail · {suggestion.replay.fail_to_pass} fail to pass</p>}
      <p>Advisory only</p>
    </>}
  </div>;
}

type EditablePolicy = {
  edit_revision: string;
  defaults: EditableLimits;
  overridden_metrics: ThresholdMetric[];
  reason: string | null;
  policy: EditableLimits & { revision: string; source: string };
};

const toleranceFields = [
  ["decode_lower_tolerance", 0.9999],
  ["decode_upper_tolerance", 0.9999],
  ["max_relative_spread", 1.9999],
  ["thermal_slack_c", 100],
] as const;

function ToleranceEditor({ profile, tenantId }: { profile: string; tenantId: string }) {
  const [policy, setPolicy] = useState<EditablePolicy | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const endpoint = `/api/v1/hypermesh/host-qualification/profiles/${encodeURIComponent(profile)}/tolerances`;

  async function request(change?: {
    tolerances: EditableLimits | null; expected_revision: string; reason: string;
  }) {
    if (pending || getEdgeAuthSnapshot().tenantId !== tenantId) return;
    setPending(true);
    setMessage(null);
    try {
      const result = await hypermeshFetch<EditablePolicy>(endpoint, change ? {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      } : { cache: "no-store" });
      if (getEdgeAuthSnapshot().tenantId !== tenantId) return;
      setPolicy(result);
      if (change) setMessage("Saved for future certification assignments.");
    } catch (error) {
      const status = portalFetchStatus(error);
      if (status === 409) setPolicy(null);
      setMessage(status === 403 ? "Network administrator access is required."
        : status === 409 ? "The policy changed. Reload it before saving again."
        : "Could not load or save tolerances for this profile.");
    } finally {
      setPending(false);
    }
  }

  const fields = toleranceFields.filter(([key]) => policy?.policy[key] !== undefined);
  return <div className="mt-3 border-t pt-2 text-sm">
    {policy ? <form key={policy.edit_revision} className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const reason = String(form.get("reason") ?? "").trim();
      const selected = fields.filter(([key]) => form.has(`override-${key}`));
      if (!reason || !selected.length) {
        setMessage("Enter a reason and select at least one tolerance to override.");
        return;
      }
      const tolerances = Object.fromEntries(selected.map(([key]) => [key, Number(form.get(key))]));
      void request({ tolerances, expected_revision: policy.edit_revision, reason });
    }}>
      <p>Active policy {policy.policy.revision} · {policy.policy.source}</p>
      {policy.reason && <p>Last change reason {policy.reason}</p>}
      {fields.map(([key, max]) => <div key={key}>
        <label className="mr-2"><input type="checkbox" name={`override-${key}`}
          defaultChecked={policy.overridden_metrics.includes(key)} disabled={pending} /> Override {thresholdLabels[key].toLowerCase()}</label>
        <label>{thresholdLabels[key]} {key === "thermal_slack_c" ? "(°C)" : "(fraction)"}
          <input className="ml-2 rounded border px-2" name={key} type="number" required min={0}
            max={max} step="any" defaultValue={policy.policy[key]} disabled={pending} />
        </label>
        <span className="ml-2">Default {policy.defaults[key]}</span>
      </div>)}
      <label className="block">Reason <input className="rounded border px-2" name="reason" required maxLength={512} disabled={pending} /></label>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>Save tolerances</Button>
        {policy.policy.source === "network" && <Button type="button" disabled={pending} onClick={(event) => {
          const form = event.currentTarget.form;
          const reason = form ? String(new FormData(form).get("reason") ?? "").trim() : "";
          if (!reason) {
            setMessage("Enter a reason to reset tolerances.");
            return;
          }
          void request({ tolerances: null, expected_revision: policy.edit_revision, reason });
        }}>Reset to defaults</Button>}
      </div>
    </form> : <Button type="button" disabled={pending} onClick={() => void request()}>Load network tolerances</Button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
