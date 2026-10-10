"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ProtectionOptions } from "@/app/dashboard/hypermesh/components/protection-options";

import {
  HostChooser,
  PAY_MOTION_COPY,
  UsdcLeasePayment,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import { PriceLabel } from "@/app/dashboard/hypermesh/components/price-label";
import {
  canStartRenterCheckout,
  checkoutHoldCopy,
} from "@/app/dashboard/hypermesh/role";
import { useTenantSession } from "@/components/tenant-session-context";
import { useAccountMe } from "@/hooks/use-account-me";
import {
  HOST_LEASE_REJECT_COPY,
  useCreateHypermeshLease,
  useHypermeshClasses,
  useHypermeshRenterHosts,
  type ProtectionMode,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";

export function RenterHardwarePage() {
  const { data: me } = useAccountMe();
  const { data: controls } = usePortalControls();
  const { switching, switchError } = useTenantSession();
  const sessionReady = checkoutMayStart(getEdgeAuthSnapshot());
  const allowCheckout = canStartRenterCheckout(controls);
  const classes = useHypermeshClasses();
  const [protection, setProtection] = useState<ProtectionMode[]>([]);
  const hosts = useHypermeshRenterHosts(null, allowCheckout && sessionReady, protection);
  const createLease = useCreateHypermeshLease();
  const choices = (classes.data ?? []).filter((row) => row.public_sku !== false);
  const [classId, setClassId] = useState("");
  const selected = choices.find((row) => row.id === classId) ?? choices[0] ?? null;
  const rows = useMemo(
    () =>
      (hosts.data ?? []).filter((host) =>
        selected ? host.class_id === selected.id : true
      ),
    [hosts.data, selected]
  );
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    setDeviceId(null);
  }, [selected?.id]);

  return (
    <div className="space-y-6">
      <header>
        <h1>Your Model</h1>
        <p className="hm-muted mt-1 text-sm">
          Rent a box hour. You load your own weights. Not Full Model checkout.
        </p>
      </header>
      <p><Link href="/dashboard/hypermesh/renter/models">Upload and manage private models</Link></p>
      {allowCheckout && switching && (
        <p className="hm-muted text-sm">Waiting for tenant session</p>
      )}
      {allowCheckout && !switching && !sessionReady && (
        <p className="hm-hold text-sm">
          {switchError || CHECKOUT_NEEDS_TENANT_SESSION}{" "}
          <Link href="/dashboard/hypermesh/enroll">Get started</Link>
        </p>
      )}
      {allowCheckout && sessionReady && (
        <section className="hm-panel">
          <h2>Box class</h2>
          {classes.isLoading ? (
            <p className="hm-muted text-sm">Loading classes</p>
          ) : !selected ? (
            <p className="hm-muted text-sm">No public classes on this plane.</p>
          ) : (
            <>
              <label htmlFor="hm-renter-class">
                Class
                <select
                  id="hm-renter-class"
                  name="class_id"
                  value={selected.id}
                  onChange={(event) => setClassId(event.target.value)}
                >
                  {choices.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.sku} ({row.id})
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-3">
                <PriceLabel cents={selected.hourly_rate_cents} unit="hour" />
              </p>
              <p className="hm-muted mt-2 text-sm">{PAY_MOTION_COPY}</p>
            </>
          )}
        </section>
      )}
      {allowCheckout && sessionReady && selected && (
        <>
          <ProtectionOptions value={protection} disabled={createLease.isPending || Boolean(createLease.data)} onChange={(value) => {
            setProtection(value);
            setDeviceId(null);
            createLease.reset();
          }} />
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : (
            <HostChooser
              hosts={rows}
              selectedId={deviceId}
              onSelect={setDeviceId}
            />
          )}
          {rows.length > 0 && (
            <button
              type="button"
              className="hm-btn"
              disabled={
                createLease.isPending || !me?.id || !deviceId || !sessionReady
              }
              onClick={() => {
                if (!me?.id || !deviceId || !selected) return;
                createLease.mutate({
                  kind: "p1_hardware",
                  renter_user_id: me.id,
                  class_id: selected.id,
                  device_id: deviceId,
                  purpose: "renter",
                  ...(protection.length ? { protection_requirements: protection } : {}),
                });
              }}
            >
              Open USDC lease
            </button>
          )}
          {createLease.data ? (
            <UsdcLeasePayment lease={createLease.data} />
          ) : null}
          {createLease.isError &&
            createLease.error.message === HOST_LEASE_REJECT_COPY && (
              <p className="hm-hold text-sm">{HOST_LEASE_REJECT_COPY}</p>
            )}
        </>
      )}
      {!allowCheckout && (
        <p className="hm-muted text-sm">{checkoutHoldCopy(controls)}</p>
      )}
    </div>
  );
}
