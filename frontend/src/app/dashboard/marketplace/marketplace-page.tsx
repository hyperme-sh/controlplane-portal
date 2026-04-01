"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMarketplaceListings, usePurchaseListing } from "@/hooks/use-marketplace";
import type { components } from "@/lib/schema/panopticon-api";

type ListingRow = components["schemas"]["ListingResponse"];

export function MarketplacePage() {
  const { data, isLoading } = useMarketplaceListings(false, 50, 0);
  const purchase = usePurchaseListing();

  const items: ListingRow[] =
    data && typeof data === "object" && "items" in data
      ? (data as { items: ListingRow[] }).items
      : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Marketplace</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Listings for this tenant (marketplace-service).
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Listings</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <ul className="space-y-3">
              {items.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
                >
                  <div>
                    <p className="font-medium">{row.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.listing_type} · {row.price_type}
                      {row.price_amount != null ? ` · ${row.price_amount}` : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={purchase.isPending}
                    onClick={() => purchase.mutate(row.id)}
                  >
                    Purchase
                  </Button>
                </li>
              ))}
              {items.length === 0 && (
                <p className="text-sm text-muted-foreground">No listings.</p>
              )}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
