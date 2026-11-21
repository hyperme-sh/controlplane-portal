"use client";
import Link from "next/link";
import { HostCertification } from "@/app/operator/hosts/host-certification";
import { ShapeReview } from "@/app/operator/benchmarks/shape-review";
import { BenchmarkReview } from "@/app/operator/benchmarks/benchmark-review";
import { useSession } from "next-auth/react";
import { NetworkAdministrationScopeAction } from "@/components/configured-scope-sync";
import { useTenantSession } from "@/components/tenant-session-context";
import { type OperatorScreen } from "@/app/operator/operator-console";
import { consoleAllowed, permissionsFromJwt, programAllowed } from "@/lib/operator/access";
import { PortalPublicFrame } from "@/components/portal-public-frame";
import { OperatorNavigation } from "@/components/operator-navigation";
import { useMarketplaceSelection } from "@/lib/use-marketplace-selection";

const retired = {
  directory: { title: "Operator directory retired", detail: "Cross-organization directory actions were a local prototype. This portal does not provide that administration task." },
  networks: { title: "Network editor retired", detail: "Network provisioning is deployment configuration. The former local network editor is not an administration service." },
  subject: { title: "Subject console retired", detail: "Subject lookup and ban actions were a local prototype. No subject lookup or write is performed here." },
  audit: { title: "Operator audit viewer retired", detail: "The former cross-service audit viewer was a local prototype. Use the activity view of the service you administer." },
  features: { title: "Feature console retired", detail: "The former feature registry exposed local prototype actions. It does not enable or configure deployed services." },
} as const;

export function OperatorRoute({ screen, pluginId }: { screen: OperatorScreen; pluginId?: string }) {
  const { status } = useSession();
  const { switching, switchError, tokenKind, accessToken, refresh } = useTenantSession();
  const { tenantId, error, ready } = useMarketplaceSelection(true);
  const sessionToken = tokenKind === "tenant_session" ? accessToken : null;
  const claims = permissionsFromJwt(sessionToken);
  if (status === "unauthenticated") {
    return <PortalPublicFrame>
      <h1>Network administration</h1>
      <p>Sign in to continue.</p>
      <Link className="portal-sign-in" href="/login">Sign in</Link>
    </PortalPublicFrame>;
  }
  if (error || switchError) return <main className="space-y-4 p-6">
    <h1>Network administration</h1>
    <p role="alert">{error ?? switchError}</p>
    {switchError && refresh && <button type="button" onClick={refresh}>Reload access</button>}
    <NetworkAdministrationScopeAction />
    <Link href="/dashboard">Return to dashboard</Link>
  </main>;
  if (status !== "authenticated" || switching || !tenantId || !ready) {
    return <p role="status">Connecting to network administration…</p>;
  }
  if (!sessionToken) return <main className="space-y-3 p-6">
    <h1>Network administration</h1>
    <p role="status">This tenant requires network administration access to manage host certification and reference benchmarks.</p>
    <NetworkAdministrationScopeAction />
  </main>;
  if (!consoleAllowed(claims)) {
    return <main className="p-6"><h1>Network administration</h1>
      <p role="alert">The current scope does not have network administration access.</p>
      <NetworkAdministrationScopeAction />
      <Link href="/dashboard">Return to dashboard</Link></main>;
  }
  if (screen in retired || screen === "plugin") {
    const destination = screen in retired ? retired[screen as keyof typeof retired] : null;
    return <main className="space-y-4 p-6">
      <h1>{destination?.title ?? "Feature page unavailable"}</h1>
      <p>{destination?.detail ?? "This feature address is not a supported administration task."}</p>
      {screen === "plugin" && pluginId === "hypermesh.hosts" && programAllowed(claims) && <Link className="block" href="/operator/hosts">Manage host certification</Link>}
      <Link className="block" href="/operator">Available administration tasks</Link>
      <Link className="block" href="/dashboard">Return to dashboard</Link>
    </main>;
  }
  // Only routes backed by live owner contracts are linked from the overview.
  if (screen === "hosts") {
    return <main className="space-y-4 p-6"><OperatorNavigation />
      {programAllowed(claims) ? <HostCertification key={tenantId} /> :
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
      <Link className="block" href="/dashboard">Return to dashboard</Link></main>;
  }
  return <main className="space-y-4 p-6">
    <OperatorNavigation />
    {programAllowed(claims) ? <div key={tenantId} className="space-y-8"><ShapeReview /><BenchmarkReview /></div> :
      <p role="alert">This account does not have benchmark review access.</p>}
  </main>;
}
