"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { hypermeshFetch, portalFetchStatus } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

type Registration = {
  request_id: string;
  host_name: string;
  state: "pending" | "approved";
  expires_at: string;
};

const hostRoute = "/dashboard/hypermesh/host";
const requestPattern = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const pathPattern = new RegExp(`^${hostRoute}/(?:connect|approve)/${requestPattern}$`);
const idPattern = new RegExp(`^${requestPattern}$`);

export function hostSetupPath(value: string, origin: string): string | null {
  try {
    const url = new URL(value.trim(), origin);
    return url.origin === origin && !url.username && !url.password && !url.search && !url.hash &&
      pathPattern.test(url.pathname) ? url.pathname : null;
  } catch {
    return null;
  }
}

export function HostEnrollmentApprovals({ canEnroll }: { canEnroll: boolean }) {
  const router = useRouter();
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  const [link, setLink] = useState("");
  const [invalid, setInvalid] = useState(false);
  const registrations = useQuery({
    queryKey: ["host-registration-inbox", tenantId],
    queryFn: () => hypermeshFetch<Registration[]>("/api/v1/hypermesh/host-registrations"),
    enabled: canEnroll && enabled,
    retry: false,
    refetchInterval: 10_000,
  });
  const status = portalFetchStatus(registrations.error);

  return <section className="hm-panel space-y-4" aria-labelledby="host-approvals">
    <h2 id="host-approvals">Host enrollment approvals</h2>
    {canEnroll && enabled && (
      registrations.isPending ? <p role="status">Checking for host setup requests…</p> :
      registrations.isError ? <p role="status">{status === 405 || status === 404
        ? "The approval list is unavailable. Open the setup or approval link from the installer below."
        : "Could not load your host setup requests. You can still open an installer link."}</p> :
      (registrations.data?.length ?? 0) > 0 ? <ul className="space-y-2">
        {registrations.data.filter(row => idPattern.test(row.request_id)).map(row =>
          <li key={row.request_id}>
            <Link className="underline" href={`${hostRoute}/approve/${row.request_id}`}>
              {row.state === "approved" ? "View approved host" : "Review and approve"} {row.host_name}
            </Link>
          </li>)}
      </ul> : <p>No requests are waiting. The installer sends a request after you finish device sign-in.</p>
    )}
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      const path = hostSetupPath(link, window.location.origin);
      if (path) router.push(path);
      else setInvalid(true);
    }}>
      <label className="block" htmlFor="host-approval-link">Setup or approval link from the installer</label>
      <div className="flex flex-wrap gap-2">
        <input id="host-approval-link" className="min-w-0 flex-1" value={link} autoComplete="off"
          aria-invalid={invalid} onChange={event => { setLink(event.target.value); setInvalid(false); }} />
        <button type="submit" className="hm-btn" disabled={!link.trim()}>Open host setup</button>
      </div>
      {invalid && <p role="alert">Enter a host setup or approval link for this Portal.</p>}
    </form>
  </section>;
}
