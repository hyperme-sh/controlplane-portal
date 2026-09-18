"use client";

import { EarningsCard } from "@/app/dashboard/hypermesh/components/host-panels";
import { useHypermeshLeases, useHypermeshPayouts } from "@/hooks/use-hypermesh";
import {
  canUseHostSell,
  sessionRoleFromControls,
} from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function HostEarningsPage() {
  const { data: controls } = usePortalControls();
  const role = sessionRoleFromControls(controls);
  const canHost =
    canUseHostSell(role) && Boolean(controls?.can_see_host_status);
  const payouts = useHypermeshPayouts(canHost);
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases) || canHost);
  return (
    <div className="space-y-6">
      <header>
        <h1>Earnings</h1>
        <p className="hm-muted mt-1 text-sm">
          Visibility only. Bank and Connect stay off this page.
        </p>
      </header>
      <section className="hm-panel">
        <EarningsCard
          payouts={payouts.data?.items ?? []}
          payoutsMissing={Boolean(payouts.data?.endpointMissing)}
          leases={leases.data ?? []}
        />
      </section>
    </div>
  );
}
