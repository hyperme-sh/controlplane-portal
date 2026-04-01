"use client";

import { useDashboardMetrics } from "@/hooks/use-dashboard-metrics";
import { useMarketplaceListings } from "@/hooks/use-marketplace";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function DashboardHome() {
  const { data: dash, isLoading: dashLoading } = useDashboardMetrics("all");
  const { data: mkt, isLoading: mktLoading } = useMarketplaceListings(
    false,
    undefined,
    false,
    5,
    0
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Overview metrics for the current tenant.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <CardTitle className="text-sm font-medium">Joined (filter)</CardTitle>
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
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Recent events</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Use audit / Kafka dashboards for live events.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
