"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";

import { CurrentScopeSelector, useConfiguredScopeSelection } from "@/components/configured-scope-sync";
import { useTenantSession } from "@/components/tenant-session-context";
import { hypermeshJoinTarget } from "@/lib/auth-guard";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { hypermeshFetch, portalFetchStatus } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

export type HostRegistration = {
  request_id: string;
  tenant_id: string;
  state: "pending" | "approved" | "denied" | "expired" | "completed" | "retired";
  host_name: string;
  class_id: string;
  hardware: {
    profile: string;
    architecture: string;
    cpu: string;
    gpu: string;
    system_memory_bytes: number;
    model_memory_bytes: number;
  };
  key_fingerprint: string;
  expires_at: string;
  device_id: string | null;
  next_action: string;
};

const gib = (bytes: number) => `${(bytes / 2 ** 30).toFixed(1)} GiB`;

function ownerAccessMessage(error: unknown): string | null {
  return [403, 404].includes(portalFetchStatus(error) ?? 0)
    ? "This account cannot review or approve this installation. Use the host owner's account and the tenant that started setup. A renter-only account cannot approve hosts."
    : null;
}

export function HostRegistrationApproval({ requestId }: { requestId: string }) {
  const joinHref = hypermeshJoinTarget(`/dashboard/hypermesh/host/approve/${encodeURIComponent(requestId)}`);
  const { tenantId } = useTenant();
  const { data: session, status: signInStatus } = useSession();
  const queryEnabled = useEdgeQueryEnabled();
  const configuredScope = useConfiguredScopeSelection();
  const { tokenKind, switching } = useTenantSession();
  const enabled = queryEnabled && tokenKind === "tenant_session";
  const client = useQueryClient();
  const key = ["host-registration", tenantId, session?.user?.email, requestId];
  const path = `/api/v1/hypermesh/host-registrations/${encodeURIComponent(requestId)}`;
  const registration = useQuery({
    queryKey: key,
    queryFn: () => hypermeshFetch<HostRegistration>(path),
    enabled,
    retry: false,
    refetchInterval: 10_000,
  });
  const decision = useMutation({
    mutationFn: (choice: "approve" | "deny") =>
      hypermeshFetch<HostRegistration>(`${path}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: choice }),
      }),
    onSuccess: (data) => client.setQueryData(key, data),
    onError: () => { void client.invalidateQueries({ queryKey: key }); },
  });

  if ((queryEnabled || switching) && !enabled) return <p role="status">Connecting your account…</p>;
  if (!enabled) {
    return <div>
      <p>Use the host owner&apos;s account and select the host organization scope for the tenant used by the installer.</p>
      {signInStatus === "authenticated" && configuredScope ? <CurrentScopeSelector id="host-installation-authority-scope" name="Host organization scope" /> : <Link href={joinHref}>Continue host setup</Link>}
    </div>;
  }
  if (portalFetchStatus(registration.error) === 401 || portalFetchStatus(decision.error) === 401) {
    return <p role="status">Returning to sign-in…</p>;
  }
  if (registration.isError) {
    return (
      <div role="alert">
        <p>{registration.error.message}</p>
        <p>{ownerAccessMessage(registration.error) ?? "Use the account and tenant that started this installation."} Approval cannot be confirmed on this page.</p>
        <button onClick={() => void registration.refetch()}>Try again</button>
        <p><Link href={joinHref}>Continue host setup</Link> if you still need to join Hypermesh.</p>
      </div>
    );
  }
  const data = registration.data;
  if (!data) return <p role="status">Loading host registration…</p>;
  const pending = data.state === "pending" && Date.parse(data.expires_at) > Date.now();
  const experimental = data.class_id === "darwin-arm64-lab";

  return (
    <section className="hm-panel space-y-5 p-6">
      <h1 className="text-2xl font-semibold">Register {data.host_name}</h1>
      <p>
        Approve only if you started this installation. It will add this host to your
        dashboard using the keys generated on that machine. Return to the installer
        to complete enrollment after approval. You do not need to copy an enroll
        token back to the box. Selling remains off.
      </p>
      <dl className="grid gap-2 sm:grid-cols-2">
        <dt>CPU</dt><dd>{data.hardware.cpu}</dd>
        <dt>GPU</dt><dd>{data.hardware.gpu}</dd>
        <dt>Architecture</dt><dd>{data.hardware.architecture}</dd>
        <dt>System memory</dt><dd>{gib(data.hardware.system_memory_bytes)}</dd>
        <dt>Memory for models</dt><dd>{gib(data.hardware.model_memory_bytes)}</dd>
        <dt>Installer profile</dt><dd>{data.hardware.profile}</dd>
        <dt>Requested hardware class</dt><dd>{data.class_id}</dd>
        <dt>Installation fingerprint (WireGuard SHA-256)</dt><dd className="break-all">{data.key_fingerprint}</dd>
        <dt>Status</dt><dd>{data.state}</dd>
        <dt>Approval expires</dt><dd>{new Date(data.expires_at).toLocaleString()}</dd>
      </dl>
      {experimental ? <p>
        Experimental Apple silicon enrollment only. The host stays paused and
        uncertified; certification and selling are unavailable for this class.
        Hardware details are reported by the installer and do not establish
        performance or hardware protection.
      </p> : <p>
        Hardware details are reported by the installer. Approval does not certify
        the machine or make it available for rent. Preflight and certification must
        finish first.
      </p>}
      <p role="status">{experimental && data.state === "completed"
        ? "Experimental host enrolled and paused. You can close this page and return to the installer."
        : data.next_action}</p>
      {decision.isError && <p role="alert">{decision.error.message} {ownerAccessMessage(decision.error)}</p>}
      {pending && (
        <div className="flex gap-3">
          <button className="hm-btn hm-btn-primary" disabled={decision.isPending}
            onClick={() => decision.mutate("approve")}>Approve this host</button>
          <button className="hm-btn" disabled={decision.isPending}
            onClick={() => decision.mutate("deny")}>Deny registration</button>
        </div>
      )}
      {!pending && data.state === "pending" && <p>This request has expired. Return to the installer to start again.</p>}
      {data.state === "completed" && <Link href="/dashboard/hypermesh">Open Hypermesh</Link>}
      <details>
        <summary>Installation identity</summary>
        <p>Request: {data.request_id}</p>
        {data.device_id && <p>Device: {data.device_id}</p>}
      </details>
    </section>
  );
}
