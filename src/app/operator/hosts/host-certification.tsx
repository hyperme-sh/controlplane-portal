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
};

type Page = {
  hosts: CertificationHost[];
  fleet_counts?: { selling: number; offline: number; paused: number };
  next_cursor: string | null;
};

const root = "/api/v1/hypermesh/host-qualification/hosts";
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
      <li className="space-y-1 py-3" key={host.device_id}>
        <h2 className="font-semibold">{host.host_name ?? host.device_id}</h2>
        <p>{host.class_id} · {!host.heartbeat_fresh ? "Offline" : host.sell_state === "selling" ? "Selling" : "Paused"}</p>
        <p>{host.certificate_current ? "Current certificate" : `Certification ${host.certification_state}`}</p>
        <p className="text-sm">Accepted {date(host.certified_at)} · Expires {date(host.certificate_expires_at)}</p>
      </li>
    )}</ul>
    <div className="flex gap-3">
      <Button disabled={query.isFetching || !enabled || !tenantId} onClick={() => void query.refetch()}>Refresh hosts</Button>
      {cursor && <Button onClick={() => setCursor(null)}>First page</Button>}
      {query.data?.next_cursor && <Button onClick={() => setCursor(query.data!.next_cursor)}>More hosts</Button>}
    </div>
  </section>;
}
