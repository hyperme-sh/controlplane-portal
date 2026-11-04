"use client";

import { useParams } from "next/navigation";

import { RenterLeaseDetailPage } from "../lease-detail-page";

export default function Page() {
  const params = useParams<{ id: string }>();
  return <RenterLeaseDetailPage leaseId={String(params.id ?? "")} />;
}
