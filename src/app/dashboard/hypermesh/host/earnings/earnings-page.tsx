"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTenantSession } from "@/components/tenant-session-context";
import { EarningsCard } from "@/app/dashboard/hypermesh/components/host-panels";
import { useHypermeshPayouts } from "@/hooks/use-hypermesh";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function HostEarningsPage() {
  const controls = usePortalControls();
  const session = useTenantSession();
  const selectedId = useSearchParams().get("lease");
  const canHost = canUseHostSell(controls.data) && Boolean(controls.data?.can_see_host_status);
  const allowed = canHost && !controls.isError && !session.switching && !session.switchError && session.tokenKind === "tenant_session";
  const payouts = useHypermeshPayouts(allowed);
  let unavailable = null;
  if (session.switching) unavailable = <p role="status">Loading access…</p>;
  else if (session.switchError || controls.isError) unavailable = <p role="alert">Earnings access is unavailable. <button onClick={() => session.switchError ? session.refresh?.() : void controls.refetch()}>Retry access</button></p>;
  else if (session.tokenKind !== "tenant_session") unavailable = <p>Select a scope to view earnings. <Link href="/dashboard">Return to overview</Link></p>;
  else if (!controls.data) unavailable = <p role="status">Loading access…</p>;
  else if (!allowed) unavailable = <p role="alert">You do not have access to host earnings in this scope.</p>;
  else if (payouts.isError || payouts.data?.endpointMissing) unavailable = <p role="alert">Earnings are unavailable. <button onClick={() => void payouts.refetch()}>Retry earnings</button></p>;
  else if (!payouts.data) unavailable = <p role="status">Loading earnings…</p>;
  return <div className="space-y-6">
    <header><h1>Earnings</h1><p className="hm-muted mt-1 text-sm">Host payout amounts and status.</p></header>
    <section className="hm-panel">{unavailable ?? <EarningsCard payouts={payouts.data?.items ?? []} selectedId={selectedId} />}</section>
  </div>;
}
