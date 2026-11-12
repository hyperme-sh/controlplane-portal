"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";

import { RenterCheckoutPage } from "../checkout-page";

export default function Page() {
  const params = useParams<{ catalogId: string }>();
  return (
    <Suspense fallback={<p className="hm-muted text-sm">Loading checkout</p>}>
      <RenterCheckoutPage catalogId={String(params.catalogId ?? "")} />
    </Suspense>
  );
}
