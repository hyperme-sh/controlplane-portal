"use client";
import Link from "next/link";
import { useTenantSession } from "@/components/tenant-session-context";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { consoleAllowed, permissionsFromJwt, programAllowed } from "@/lib/operator/access";

/** Navigation is a display gate; routes and APIs enforce authorization. */
export function OperatorNavigation() {
  const { switching, switchError } = useTenantSession();
  const snapshot = getEdgeAuthSnapshot();
  const claims = permissionsFromJwt(snapshot.tokenKind === "tenant_session" ? snapshot.accessToken : null);
  if (switching || switchError || !consoleAllowed(claims)) return null;
  return <nav aria-label="Network administration" className="space-y-2 border-t border-border pt-4">
    <h2 className="font-semibold">Network administration</h2>
    <Link className="block" href="/operator">Administration overview</Link>
    {programAllowed(claims) && <Link className="block" href="/operator/benchmarks">Benchmark review</Link>}
  </nav>;
}
