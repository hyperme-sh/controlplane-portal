"use client";

import { useSearchParams } from "next/navigation";

import { CheckoutSummary } from "@/app/dashboard/hypermesh/components/renter-panels";
import { catalogPriceId } from "@/app/dashboard/hypermesh/money";
import { useAccountMe } from "@/hooks/use-account-me";
import {
  useCreateHypermeshLease,
  useHypermeshCatalog,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterCheckoutPage({ catalogId }: { catalogId: string }) {
  const params = useSearchParams();
  const canceled = params.get("canceled") === "1" || params.get("paid") === "0";
  const failed = params.get("failed") === "1";
  const queryPrice = params.get("price_id");
  const { data: me } = useAccountMe();
  const { data: controls } = usePortalControls();
  const catalog = useHypermeshCatalog();
  const createLease = useCreateHypermeshLease();
  const entry = (catalog.data ?? []).find((row) => row.id === catalogId);
  const priceId = queryPrice?.trim() || catalogPriceId(entry ?? {});

  return (
    <div className="space-y-6">
      <header>
        <h1>Checkout</h1>
      </header>
      <CheckoutSummary entry={entry} canceled={canceled} failed={failed} />
      {controls?.can_checkout && entry && (
        <button
          type="button"
          className="hm-btn"
          disabled={createLease.isPending || !me?.id}
          onClick={() => {
            const origin = window.location.origin;
            const encoded = encodeURIComponent(catalogId);
            createLease.mutate({
              kind: "p2_loaded_model",
              renter_user_id: me?.id as string,
              catalog_id: entry.id,
              ...(priceId ? { price_id: priceId } : {}),
              success_url: `${origin}/dashboard/hypermesh/renter/checkout/return`,
              cancel_url: `${origin}/dashboard/hypermesh/renter/checkout/${encoded}?canceled=1`,
              purpose: "renter",
            });
          }}
        >
          Start Checkout
        </button>
      )}
      {!controls?.can_checkout && (
        <p className="hm-muted text-sm">Checkout needs a renter group grant.</p>
      )}
    </div>
  );
}
