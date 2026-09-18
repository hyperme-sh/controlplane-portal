import { Suspense } from "react";

import { RenterCheckoutReturnPage } from "./return-page";

export default function Page() {
  return (
    <Suspense fallback={<p className="hm-muted text-sm">Loading receipt</p>}>
      <RenterCheckoutReturnPage />
    </Suspense>
  );
}
