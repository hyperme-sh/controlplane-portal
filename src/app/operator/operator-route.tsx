"use client";
import Link from "next/link";
import { HostCertification } from "@/app/operator/hosts/host-certification";
import { BenchmarkReview } from "@/app/operator/benchmarks/benchmark-review";
import { useSession } from "next-auth/react";
import { useTenantSession } from "@/components/tenant-session-context";
import { type OperatorScreen } from "@/app/operator/operator-console";
import { consoleAllowed, permissionsFromJwt, programAllowed, resolveAllowed } from "@/lib/operator/access";
import { useMarketplaceSelection } from "@/lib/use-marketplace-selection";

export function OperatorRoute({ screen, pluginId }: { screen: OperatorScreen; pluginId?: string }) {
  const { status } = useSession();
  const { switching, switchError, tokenKind, accessToken } = useTenantSession();
  const { tenantId, error, ready } = useMarketplaceSelection(true);
  const sessionToken = tokenKind === "tenant_session" ? accessToken : null;
  const claims = permissionsFromJwt(sessionToken);
  if (error) return <p role="alert">{error}</p>;
  if (status !== "authenticated" || switching || !tenantId || !ready) {
    return <p role="status">Connecting to network administration…</p>;
  }
  if (switchError) return <p role="alert">{switchError}</p>;
  if (!sessionToken) return <p role="status">Checking administration access…</p>;
  if (!consoleAllowed(claims)) {
    return <main className="p-6"><h1>Network administration</h1>
      <p role="alert">This account does not have network administration access.</p>
      <Link href="/dashboard">Return to dashboard</Link></main>;
  }
  // Other screens contain local-only prototype actions, not live administration.
  if (screen === "hosts") {
    return <main className="space-y-4 p-6"><Link href="/operator">Network administration</Link>
      {programAllowed(claims) ? <HostCertification key={tenantId} canRun={resolveAllowed(claims)} /> :
        <p role="alert">This account does not have host certification administration access.</p>}</main>;
  }
  if (screen !== "benchmarks") {
    return <main className="space-y-4 p-6"><h1 className="text-xl font-semibold">Network administration</h1>
      {programAllowed(claims) && <section className="space-y-3 rounded border p-4">
        <h2 className="font-semibold">Hosts and certification</h2>
        <p>Inspect each host’s certificate, heartbeat, inventory and latest job. Review benchmark references separately; an approved benchmark is not a current host certificate.</p>
        <Link className="block underline" href="/operator/hosts">Manage host certification</Link>
        <Link className="block underline" href="/operator/benchmarks">Review reference benchmarks</Link>
      </section>}
      {screen !== "home" && <p>This administration page is not available yet.</p>}
      <Link className="block" href="/dashboard">Return to dashboard</Link></main>;
  }
  return <main className="space-y-4 p-6">
    <Link href="/operator">Network administration</Link>
    {programAllowed(claims) ? <BenchmarkReview key={tenantId} /> :
      <p role="alert">This account does not have benchmark review access.</p>}
  </main>;
}
