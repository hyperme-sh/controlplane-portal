"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LeasePaymentPanel } from "@/app/dashboard/hypermesh/renter/checkout/lease-payment";
import { ProtectionOptions } from "@/app/dashboard/hypermesh/components/protection-options";

import {
  HostChooser,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import { useAccountingCapabilities } from "@/hooks/use-accounting";
import { AccountingOverview } from "@/components/accounting-overview";
import {
  canStartRenterCheckout,
  checkoutHoldCopy,
} from "@/app/dashboard/hypermesh/role";
import { useTenantSession } from "@/components/tenant-session-context";
import {
  HOST_LEASE_REJECT_COPY,
  useCreateHypermeshLease,
  useHypermeshClasses,
  useHypermeshRenterHosts,
  type ProtectionMode,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { BuyerUseSelect, type BuyerUse } from "@/components/hypermesh/buyer-use-select";
import { usesHostedBuyerCheckout, usesInternalQuota } from "@/lib/public-runtime-config";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";

export function RenterHardwarePage() {
  const { data: controls } = usePortalControls();
  const { switching, switchError } = useTenantSession();
  const sessionReady = checkoutMayStart(getEdgeAuthSnapshot());
  const allowCheckout = canStartRenterCheckout(controls);
  const classes = useHypermeshClasses();
  const [protection, setProtection] = useState<ProtectionMode[]>([]);
  const hosts = useHypermeshRenterHosts(null, allowCheckout && sessionReady, protection);
  const buyerUseRequired = usesHostedBuyerCheckout();
  const caps = useAccountingCapabilities(!buyerUseRequired);
  const createLease = useCreateHypermeshLease(caps.scope.organizationId);
  const [requestId,setRequestId]=useState<string|null>(null);
  const hostedReady = !usesInternalQuota() && Boolean(caps.scope.enabled && (buyerUseRequired || caps.data?.checkout));
  const [buyerUse, setBuyerUse] = useState<BuyerUse | "">("");
  const quotaReady = !buyerUseRequired && Boolean(caps.scope.enabled &&
    caps.data?.units.includes("milliseconds") && caps.data.operations.includes("reserve"));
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
    setRequestId(null);
  }, [selected?.id]);

  return (
    <div className="space-y-6">
      <header>
        <h1>Your Model</h1>
        <p className="hm-muted mt-1 text-sm">
          Rent a box hour. You load your own weights. Not Full Model checkout.
        </p>
      </header>
      {!buyerUseRequired && <AccountingOverview />}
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
                  disabled={createLease.isPending}
                  onChange={(event) => { setClassId(event.target.value); setRequestId(null); createLease.reset(); }}
                >
                  {choices.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.sku} ({row.id})
                    </option>
                  ))}
                </select>
              </label>
              <p>{hostedReady ? "Review the owner’s USD quote before paying." : "Reserve one hour from organization quota."}</p>
            </>
          )}
        </section>
      )}
      {allowCheckout && sessionReady && selected && (
        <>
          <ProtectionOptions value={protection} disabled={createLease.isPending || Boolean(createLease.data)} onChange={(value) => {
            setRequestId(null);
            setProtection(value);
            setDeviceId(null);
            createLease.reset();
          }} />
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : (
            <HostChooser
              disabled={createLease.isPending}
              hosts={rows}
              selectedId={deviceId}
              onSelect={id => { if (createLease.isPending) return; setDeviceId(id); setRequestId(null); createLease.reset(); }}
            />
          )}
          {buyerUseRequired && rows.length > 0 && (
            <BuyerUseSelect value={buyerUse}
              disabled={createLease.isPending || createLease.isSuccess}
              onChange={(value) => {
                setBuyerUse(value);
                setRequestId(null);
                createLease.reset();
              }}
            />
          )}
          {rows.length > 0 && (
            <button
              type="button"
              className="hm-btn"
              disabled={
                createLease.isPending || createLease.isSuccess || !deviceId || !sessionReady || !(quotaReady || hostedReady) || (buyerUseRequired && !buyerUse)
              }
              onClick={() => {
                if (!deviceId || !selected || !(quotaReady || hostedReady) || (buyerUseRequired && !buyerUse)) return;
                const id=requestId??crypto.randomUUID();setRequestId(id);
                createLease.mutate({
                  request_id:id,
                  kind: "p1_hardware",
                  class_id: selected.id,
                  device_id: deviceId,
                  purpose: "renter",
                  ...(buyerUseRequired && buyerUse ? { buyer_use: buyerUse } : {}),
                  ...(protection.length ? { protection_requirements: protection } : {}),
                });
              }}
            >
              {hostedReady ? "Review USD lease" : "Reserve lease"}
            </button>
          )}
          {createLease.data ? (
            <>{hostedReady ? <LeasePaymentPanel leaseId={createLease.data.id} /> : <p role="status">Lease reserved. Organization usage refreshed.</p>}</>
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
