"use client";

import { PageRecovery } from "@/components/page-recovery";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="en"><head><title>Portal unavailable</title></head><body><PageRecovery retry={reset} /></body></html>;
}
