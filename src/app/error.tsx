"use client";

import { useEffect } from "react";
import { reportBrowserCrash } from "@/lib/crash-browser";
import { PageRecovery } from "@/components/page-recovery";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportBrowserCrash("render-error", error); }, [error]);
  return <PageRecovery retry={reset} />;
}
