export const metadata = { title: "Host enrollment" };

import { Suspense } from "react";

import { HypermeshEnrollPage } from "./enroll-page";

export default function Page() {
  return (
    <Suspense fallback={<p className="hm-muted text-sm">Loading…</p>}>
      <HypermeshEnrollPage />
    </Suspense>
  );
}
