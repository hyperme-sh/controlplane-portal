"use client";

import { useEffect } from "react";
import { reportBrowserCrash } from "@/lib/crash-browser";
import { PageRecovery } from "@/components/page-recovery";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportBrowserCrash("render-error", error); }, [error]);
  return <html lang="en"><head><title>Portal unavailable</title></head><body><PageRecovery retry={reset} /></body></html>;
}
