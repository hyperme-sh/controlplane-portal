"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { certificationAccount, certificationScope } from "@/lib/operator/certification-intents";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { hypermeshFetch } from "@/lib/portal-fetch";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { useTenant } from "@/lib/tenant-context";

type CertificationLimits = {
  decode_lower_tolerance: number;
  max_relative_spread: number;
  thermal_slack_c: number;
};

type ThresholdSuggestion = {
  status: "insufficient_coverage" | "advisory";
  run_count: number;
  host_count: number;
  repeated_host_count: number;
  changes: Partial<Record<keyof CertificationLimits, { active: number; suggested: number }>>;
  replay: { pass_to_fail: number; fail_to_pass: number } | null;
};

type BenchmarkSeries = {
  protocol: "sustained-decode-v3";
  shape_signature: string;
  catalog_id: string;
  runtime_image_sha256: string;
  context_tokens: number;
  measurement_summary: { sample_count: number; median_tok_s: number; spread_tok_s: number };
  class_reference: { revision: string; decode_tok_s: number } | null;
  current_limits?: CertificationLimits;
  suggestion?: ThresholdSuggestion;
  assigned_limits?: (CertificationLimits & { revision: string; source: string }) | null;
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
  latest_job?: {
    status: string;
    completed_at: string | null;
    series_calibration?: BenchmarkSeries | null;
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
        <HostBenchmark job={host.latest_job} />
      </li>
    )}</ul>
    <div className="flex gap-3">
      <Button disabled={query.isFetching || !enabled || !tenantId} onClick={() => void query.refetch()}>Refresh hosts</Button>
      {cursor && <Button onClick={() => setCursor(null)}>First page</Button>}
      {query.data?.next_cursor && <Button onClick={() => setCursor(query.data!.next_cursor)}>More hosts</Button>}
    </div>
  </section>;
}

function HostBenchmark({ job }: { job: CertificationHost["latest_job"] }) {
  const series = job?.series_calibration;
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
      <dt>Runtime digest</dt><dd className="break-all font-mono">{series.runtime_image_sha256}</dd>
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
    {series.suggestion && <SuggestedLimits suggestion={series.suggestion} />}
  </details>;
}

const thresholdLabels: Record<keyof CertificationLimits, string> = {
  decode_lower_tolerance: "Decode tolerance",
  max_relative_spread: "Maximum spread",
  thermal_slack_c: "Thermal slack",
};

function SuggestedLimits({ suggestion }: { suggestion: ThresholdSuggestion }) {
  return <div className="mt-3 border-t pt-2 text-sm">
    <p className="font-medium">Threshold suggestions</p>
    <p>{suggestion.run_count} comparable runs · {suggestion.host_count} hosts · {suggestion.repeated_host_count} hosts with repeated runs</p>
    {suggestion.status === "insufficient_coverage" ? <p>Insufficient independent host coverage.</p> : <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {(Object.keys(thresholdLabels) as (keyof CertificationLimits)[]).map((key) => {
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
