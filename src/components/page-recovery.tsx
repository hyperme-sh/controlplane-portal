"use client";

import Link from "next/link";
import { publicSetting } from "@/lib/public-runtime-config";

export function PageRecovery({ missing = false, retry }: { missing?: boolean; retry?: () => void }) {
  const brand = publicSetting("NEXT_PUBLIC_PORTAL_BRAND") || "Hypermesh";
  return <main className="mx-auto max-w-xl space-y-4 p-6">
    <p>{brand}</p>
    <h1>{missing ? "Page unavailable" : "This page could not be loaded"}</h1>
    <p>{missing ? "This address may be outdated or the page may not be available." : "Try loading the page again, or return to the overview."}</p>
    <div className="flex flex-wrap gap-4">
      {retry && <button type="button" onClick={retry}>Try again</button>}
      <Link href="/dashboard">Return to overview</Link>
    </div>
  </main>;
}
