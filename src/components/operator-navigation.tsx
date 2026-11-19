"use client";
import { useMarketplaceSelection } from "@/lib/use-marketplace-selection";
import { useNetworkAdministrationAvailable } from "@/components/configured-scope-sync";
import Link from "next/link";
import { useTenantSession } from "@/components/tenant-session-context";
import { consoleAllowed, permissionsFromJwt, programAllowed } from "@/lib/operator/access";

/** Navigation is a display gate; routes and APIs enforce authorization. */
export function OperatorNavigation({ overviewOnly = false }: { overviewOnly?: boolean }) {
  const available = useNetworkAdministrationAvailable();
  useMarketplaceSelection();
  const { switching, switchError, tokenKind, accessToken } = useTenantSession();
  const claims = permissionsFromJwt(tokenKind === "tenant_session" ? accessToken : null);
  const authorized = !switching && !switchError && consoleAllowed(claims);
  if (!authorized) {
    return available ? <Link className="block" href="/operator">Network administration</Link> : null;
  }
  return <nav aria-label="Network administration" className="space-y-2 border-t border-border pt-4">
    <h2 className="font-semibold">Network administration</h2>
    <Link className="block" href="/operator">{overviewOnly ? "Network administration" : "Administration overview"}</Link>
    {programAllowed(claims) && <>
      <Link className="block" href="/operator/hosts">Host certification</Link>
      <Link className="block" href="/operator/benchmarks">Benchmark review</Link>
    </>}
  </nav>;
}
