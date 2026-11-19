"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { CurrentScopeSelector, useConfiguredScopeSelection } from "@/components/configured-scope-sync";
import { useTenantSession } from "@/components/tenant-session-context";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { hypermeshJoinTarget } from "@/lib/auth-guard";
import { hypermeshFetch, portalFetchStatus } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";
import type { HostRegistration } from "../../approve/[requestId]/registration-approval";

const waitLimit = 10 * 60_000;

export function HostSetupConnect({ requestId, verificationUrl }: { requestId: string; verificationUrl: string }) {
  const router = useRouter();
  const { tenantId } = useTenant();
  const { data: session, status: signInStatus } = useSession();
  const queryEnabled = useEdgeQueryEnabled();
  const configuredScope = useConfiguredScopeSelection();
  const { tokenKind, switching } = useTenantSession();
  const enabled = queryEnabled && tokenKind === "tenant_session";
  const popup = useRef<Window | null>(null);
  const [started, setStarted] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [expired, setExpired] = useState(false);
  const approval = `/dashboard/hypermesh/host/approve/${encodeURIComponent(requestId)}`;
  const next = `/dashboard/hypermesh/host/connect/${encodeURIComponent(requestId)}`;
  const registration = useQuery({
    queryKey: ["host-setup-connect", tenantId, session?.accountSubject, requestId],
    queryFn: () => hypermeshFetch<HostRegistration>(`/api/v1/hypermesh/host-registrations/${encodeURIComponent(requestId)}`),
    enabled: enabled && !expired,
    retry: false,
    refetchIntervalInBackground: true,
    // Before the installer creates the request, owner-scoped 404 means wait.
    // A wrong account also stays 404 and eventually gets actionable guidance.
    refetchInterval: (query) => expired || (query.state.error && portalFetchStatus(query.state.error) !== 404) ? false : 2_000,
  });
  function closeSignIn() {
    // Browser isolation policies may detach the handle. Approval navigation
    // must still work, and the terminal remains the fallback.
    try { popup.current?.close(); } catch { /* Window already detached. */ }
    popup.current = null;
  }
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), waitLimit);
    return () => { clearTimeout(timer); closeSignIn(); };
  }, []);
  useEffect(() => {
    if (enabled && registration.data?.request_id === requestId) {
      closeSignIn();
      router.replace(approval);
    }
  }, [enabled, registration.data, requestId, approval, router]);

  function signIn() {
    // Only the server-configured issuer may retain this opener. The handle lets
    // completion close the sign-in window and reveal the installation review.
    // Never read credentials from the child or accept postMessage authority.
    const child = window.open(verificationUrl, "_blank");
    popup.current = child;
    setBlocked(!child);
    setStarted(true);
  }

  if ((queryEnabled || switching) && !enabled) return <p role="status">Connecting your account…</p>;
  if (!enabled) return <div>
    <p>Use the host owner&apos;s account and select the host organization scope for the tenant used by the installer.</p>
    {signInStatus === "authenticated" && configuredScope ? <CurrentScopeSelector id="host-installation-authority-scope" name="Host organization scope" /> :
      <Link href={hypermeshJoinTarget(next)}>Continue host setup</Link>}
    <p><a className="underline" href={verificationUrl} target="_blank" rel="noopener noreferrer">
      Open device sign-in
    </a> to enter the code shown in the installer.</p>
  </div>;
  const status = portalFetchStatus(registration.error);
  if (status === 401) return <p role="status">Returning to sign-in…</p>;
  if (expired || (registration.isError && status !== 404)) return <div role="alert">
    <p>{expired ? "This browser handoff timed out." : "This account cannot continue host setup."} Check the installer terminal for errors or a fresh link. Use the same owner account and tenant in both windows.</p>
    <p>The terminal also displays the actual approval link after sign-in completes.</p>
  </div>;
  return <section className="hm-panel space-y-5 p-6">
    <h1 className="text-2xl font-semibold">Connect your host</h1>
    <p>Keep this page open. Continue sign-in in a second window and enter the user code shown in the installer terminal. This page will continue automatically to review this installation.</p>
    <button className="hm-btn hm-btn-primary" onClick={signIn} disabled={started}>Continue device sign-in</button>
    {blocked && <p>Your browser blocked the sign-in window.</p>}
    <p><a className="underline" href={verificationUrl} target="_blank" rel="noopener noreferrer"
      onClick={() => setStarted(true)}>Open device sign-in</a> if the window does not open, then return here.</p>
    {started && <p role="status">Waiting for the installer to finish sign-in and prepare your host… Return here if the sign-in window says successful.</p>}
    <p>Keep the installer terminal running. It will also display a backup approval link after sign-in. You will review the host and choose whether to approve it.</p>
  </section>;
}
