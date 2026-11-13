"use client";

import Link from "next/link";
import { ExperimentWelcome } from "@/components/experiment-welcome";
import { ArrowUpRight } from "lucide-react";
import { useAccountMe } from "@/hooks/use-account-me";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { showAiuditorNav } from "@/lib/portal-grants";
import { useDashboardMetrics } from "@/hooks/use-dashboard-metrics";
import { useMarketplaceListings } from "@/hooks/use-marketplace";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function DashboardHome() {
  const { data: account } = useAccountMe();
  const { data: controls } = usePortalControls();
  return (
    <div className="mx-auto max-w-5xl space-y-8 py-4">
      <ExperimentWelcome dashboard />
      <nav aria-label="Products" className="divide-y divide-border border-y border-border">
        <Link className="workspace-entry" href="/dashboard/hypermesh">
          <span><strong>Hypermesh</strong><small>Rent compute and manage your hosts.</small></span>
          <ArrowUpRight aria-hidden="true" />
        </Link>
        {showAiuditorNav(controls) && (
          <Link className="workspace-entry" href="/dashboard/aiuditor">
            <span><strong>AIuditor</strong><small>Review policies, violations, and receipts.</small></span>
            <ArrowUpRight aria-hidden="true" />
          </Link>
        )}
      </nav>
      {account?.role?.name?.toLowerCase() === "admin" && <TenantMetrics />}
    </div>
  );
}

function TenantMetrics() {
  const { data: dash, isLoading: dashLoading } = useDashboardMetrics();
  const { data: mkt, isLoading: mktLoading } = useMarketplaceListings(
    false,
    undefined,
    false,
    5,
    0
  );

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Tenant activity</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total users</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {dashLoading ? "—" : (dash?.total_users ?? "—")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Joined (all time)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {dashLoading ? "—" : (dash?.joined_users ?? "—")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Marketplace listings</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {mktLoading
                ? "—"
                : mkt && typeof mkt === "object" && "total" in mkt
                  ? String((mkt as { total: number }).total)
                  : "—"}
            </p>
          </CardContent>
        </Card>

      </div>
    </div>
  );
}
