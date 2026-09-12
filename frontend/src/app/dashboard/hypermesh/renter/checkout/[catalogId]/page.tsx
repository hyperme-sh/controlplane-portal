"use client";

import { useParams } from "next/navigation";

import { RenterCheckoutPage } from "../checkout-page";

export default function Page() {
  const params = useParams<{ catalogId: string }>();
  return <RenterCheckoutPage catalogId={String(params.catalogId ?? "")} />;
}
