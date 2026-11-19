"use client";

import { HostEnrollmentGuide } from "@/app/dashboard/hypermesh/host-enrollment-guide";
import Link from "next/link";
import { useMemo, useState } from "react";
import { HostEnrollmentApprovals } from "./enrollment-approvals";

import { CopyId, certifiedLabel } from "@/app/dashboard/hypermesh/brand-axes";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import {
  pathAFromClass,
  useCallerHostOrg,
  useCreateHostDevice,
  useDeenrollDevice,
  useHypermeshClasses,
  useHypermeshHosts,
  useMintEnrollToken,
  type HardwareClass,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { canManageHost } from "@/lib/hypermesh-host-org";
import { useTenant } from "@/lib/tenant-context";

function hostTenantId(
  sessionTenant: string | null,
  hosts: readonly { tenant_id?: string }[]
): string | null {
  if (sessionTenant?.trim()) return sessionTenant.trim();
  const fromHost = hosts.find((row) => row.tenant_id?.trim())?.tenant_id;
  return fromHost?.trim() || null;
}

function registrationClasses(rows: HardwareClass[] | undefined): HardwareClass[] {
  return (rows ?? []).filter((row) => row.public_sku !== false || row.id === "darwin-arm64-lab");
}

export function HostEnrollPage() {
  const { tenantId } = useTenant();
  const { data: controls } = usePortalControls();
  const canEnroll = canUseHostSell(controls);
  const hosts = useHypermeshHosts(
    canEnroll && Boolean(controls?.can_see_host_status)
  );
  const classes = useHypermeshClasses(true);
  // The host list covers every organization in the tenant; registration and
  // host buttons use the caller's own organization from its membership.
  const caller = useCallerHostOrg(canEnroll);
  const mint = useMintEnrollToken();
  const retire = useDeenrollDevice();
  const create = useCreateHostDevice();
  const [token, setToken] = useState<string | null>(null);
  const [issuedTenant, setIssuedTenant] = useState<string | null>(null);
  const [serial, setSerial] = useState("");
  const [issuedName, setIssuedName] = useState("");
  const listed = hosts.data ?? [];
  const choices = registrationClasses(classes.data);
  const [classId, setClassId] = useState("");
  const selectedClass =
    choices.find((row) => row.id === classId) ?? choices[0] ?? null;
  const tenant = issuedTenant || hostTenantId(tenantId, listed);
  const hostOrgId = caller.data?.host_org_id ?? null;
  const serialTrimmed = serial.trim();

  const registerReady = useMemo(
    () =>
      canEnroll &&
      Boolean(hostOrgId) &&
      Boolean(selectedClass) &&
      serialTrimmed.length > 0,
    [canEnroll, hostOrgId, selectedClass, serialTrimmed]
  );

  return (
    <div className="space-y-6">
      <header>
        <h1>Enroll a box</h1>
      </header>

      <HostEnrollmentApprovals canEnroll={canEnroll} />
      <HostEnrollmentGuide />

      <details className="hm-panel">
        <summary className="cursor-pointer font-medium">Set up a host with a token</summary>
        <div className="mt-4 space-y-5">
          <section aria-labelledby="hm-host-tenant">
            <h2 id="hm-host-tenant">Tenant id</h2>
            <p className="hm-muted mb-2 text-sm">
              Paste as <span className="hm-mono">HYPERMESH_TENANT_ID</span> on the
              box. Same tenant as this session.
            </p>
            {tenant ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="hm-mono break-all text-sm">{tenant}</p>
                <CopyId value={tenant} label="tenant id" />
              </div>
            ) : (
              <p className="hm-muted text-sm">
                Use{" "}
                <Link href="/dashboard/hypermesh/enroll">Get started</Link> to
                select the marketplace tenant first.
              </p>
            )}
          </section>

          <section aria-labelledby="hm-host-register">
            <h2 id="hm-host-register">Register a box</h2>
            <p className="hm-muted mb-3 text-sm">
              Register each host to get its own token.
            </p>
            {selectedClass?.id === "darwin-arm64-lab" && (
              <p className="hm-muted mb-3 text-sm">
                Experimental Apple silicon enrollment only. This class has no fixed
                RAM capacity, certification, selling eligibility or hardware-protection qualification.
              </p>
            )}
            {!canEnroll ? (
              <p className="hm-muted text-sm">
                Host organization membership is required. Open{" "}
                <Link href="/dashboard/hypermesh/enroll">Get started</Link>.
              </p>
            ) : caller.isLoading ? (
              <p className="hm-muted text-sm">Checking host organization</p>
            ) : !hostOrgId ? (
              <p className="hm-muted text-sm">
                Add host organization membership on{" "}
                <Link href="/dashboard/hypermesh/enroll">Get started</Link> first,
                then register the box.
              </p>
            ) : (
              <form
                className="space-y-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!selectedClass || !hostOrgId || !serialTrimmed) return;
                  // The server registers under the caller's own organization.
                  const created = await create.mutateAsync({
                    class_id: selectedClass.id,
                    serial: serialTrimmed,
                    path_a: pathAFromClass(selectedClass, serialTrimmed),
                    role: "host",
                  });
                  setToken(created.issued_enroll_token ?? null);
                  setIssuedTenant(created.tenant_id ?? null);
                  setIssuedName(serialTrimmed);
                  setSerial("");
                }}
              >
                <label htmlFor="hm-host-serial">
                  Host name
                  <input
                    id="hm-host-serial"
                    name="serial"
                    value={serial}
                    onChange={(event) => setSerial(event.target.value)}
                    autoComplete="off"
                  />
                </label>
                <label htmlFor="hm-host-class">
                  Class
                  <select
                    id="hm-host-class"
                    name="class_id"
                    value={selectedClass?.id ?? ""}
                    onChange={(event) => setClassId(event.target.value)}
                  >
                    {choices.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.sku} ({row.id})
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="submit"
                  className="hm-btn"
                  disabled={!registerReady || create.isPending}
                >
                  Register box
                </button>
              </form>
            )}
          </section>
        </div>
      </details>

      <section className="hm-panel" aria-labelledby="hm-host-listed">
        <h2 id="hm-host-listed">Registered boxes</h2>
        {hosts.isLoading ? (
          <p className="hm-muted text-sm">Loading hosts</p>
        ) : listed.length === 0 ? (
          <p className="hm-muted text-sm">No hosts registered.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Host name / serial</th>
                <th>Certified</th>
                <th>Enrolled</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {listed.map((host) => (
                <tr key={host.id}>
                  <td className="hm-mono">{host.host_name || host.serial}</td>
                  <td>{certifiedLabel(host.path_b_state)}</td>
                  <td>{host.enrolled ? "yes" : "no"}</td>
                  <td>
                    {canEnroll && canManageHost(caller.data, host) && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="hm-btn"
                          disabled={mint.isPending || host.enrolled}
                          onClick={async () => {
                            const res = await mint.mutateAsync(host.id);
                            setToken(res.enroll_token);
                            setIssuedTenant(host.tenant_id ?? null);
                            setIssuedName(host.host_name || host.serial);
                          }}
                        >
                          {host.enrolled ? "Already enrolled" : "Mint enroll token"}
                        </button>
                        {host.enrolled && (
                          <button
                            type="button"
                            className="hm-btn"
                            disabled={retire.isPending}
                            onClick={() => {
                              if (window.confirm("Retire this identity permanently? Active leases will end and credentials will be revoked. Register the box again for a new identity.")) retire.mutate(host.id);
                            }}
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
      </section>

      {token && (
        <section className="hm-panel" aria-labelledby="hm-host-token">
          <h2 id="hm-host-token">Enroll token</h2>
          <p className="hm-muted mb-2 text-sm">
            Copy these settings into <code>agent.env</code> on the host. The token is shown only once.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <p className="hm-mono break-all text-xs">Copy now: {token}</p>
            <CopyId value={token} label="enroll token" />
          </div>
          {tenant && (
            <pre className="hm-mono mt-3 overflow-x-auto text-xs">
              {`HYPERMESH_TENANT_ID=${tenant}\nHYPERMESH_HOST_NAME=${issuedName}\nHYPERMESH_ENROLL_TOKEN=${token}\nHYPERMESH_REENROLL=1`}
            </pre>
          )}
        </section>
      )}
    </div>
  );
}
