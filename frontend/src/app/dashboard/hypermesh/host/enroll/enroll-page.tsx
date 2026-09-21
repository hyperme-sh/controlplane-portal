"use client";

import { useState } from "react";

import { certifiedLabel } from "@/app/dashboard/hypermesh/brand-axes";
import {
  useDeenrollDevice,
  useHypermeshHosts,
  useMintEnrollToken,
} from "@/hooks/use-hypermesh";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function HostEnrollPage() {
  const { data: controls } = usePortalControls();
  const canEnroll = canUseHostSell(controls);
  const hosts = useHypermeshHosts(
    canEnroll && Boolean(controls?.can_see_host_status)
  );
  const mint = useMintEnrollToken();
  const retire = useDeenrollDevice();
  const [token, setToken] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <header>
        <h1>Enroll</h1>
        <p className="hm-muted mt-1 text-sm">
          Mint an enroll token for the host agent. Token shown once. No WireGuard
          keys on this page.
        </p>
      </header>
      <section className="hm-panel">
        {hosts.isLoading ? (
          <p className="hm-muted text-sm">Loading hosts</p>
        ) : (hosts.data ?? []).length === 0 ? (
          <p className="hm-muted text-sm">No hosts registered.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Serial</th>
                <th>Certified</th>
                <th>Enrolled</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {(hosts.data ?? []).map((host) => (
                <tr key={host.id}>
                  <td className="hm-mono">{host.serial}</td>
                  <td>{certifiedLabel(host.path_b_state)}</td>
                  <td>{host.enrolled ? "yes" : "no"}</td>
                  <td>
                    {canEnroll && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="hm-btn"
                          disabled={mint.isPending}
                          onClick={async () => {
                            const res = await mint.mutateAsync(host.id);
                            setToken(res.enroll_token);
                          }}
                        >
                          Mint enroll token
                        </button>
                        {host.enrolled && (
                          <button
                            type="button"
                            className="hm-btn"
                            disabled={retire.isPending}
                            onClick={() => retire.mutate(host.id)}
                          >
                            Retire box
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {token && (
          <p className="hm-mono mt-3 break-all text-xs">Copy now: {token}</p>
        )}
      </section>
    </div>
  );
}
