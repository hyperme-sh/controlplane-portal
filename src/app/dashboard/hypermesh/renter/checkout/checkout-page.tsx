"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LeasePaymentPanel } from "@/app/dashboard/hypermesh/renter/checkout/lease-payment";
import { ProtectionOptions } from "@/app/dashboard/hypermesh/components/protection-options";

import {
  HostChooser,
  UNCERTIFIED_LEASE_COPY,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import {
  canStartRenterCheckout,
  checkoutHoldCopy,
} from "@/app/dashboard/hypermesh/role";
import { useTenantSession } from "@/components/tenant-session-context";
import {
  useCreateHypermeshLease,
  useHypermeshCatalog,
  useHypermeshRenterHosts,
  type ProtectionMode,
} from "@/hooks/use-hypermesh";
import { useAccountingCapabilities } from "@/hooks/use-accounting";
import { AccountingOverview } from "@/components/accounting-overview";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { usesHostedBuyerCheckout, usesInternalQuota } from "@/lib/public-runtime-config";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";

export function RenterCheckoutPage({ catalogId }: { catalogId: string }) {
  const hostedUnavailable = usesHostedBuyerCheckout();
  const caps = useAccountingCapabilities(!hostedUnavailable);
  const [requestId, setRequestId] = useState<string | null>(null);
  const { data: controls } = usePortalControls();
  const { switching, switchError } = useTenantSession();
  const sessionReady = checkoutMayStart(getEdgeAuthSnapshot());
  const allowCheckout = canStartRenterCheckout(controls);
  const catalog = useHypermeshCatalog();
  const createLease = useCreateHypermeshLease(caps.scope.organizationId);
  const hostedReady = !usesInternalQuota() && Boolean(caps.scope.enabled && caps.data?.checkout);
  const quotaReady = !hostedUnavailable && Boolean(caps.scope.enabled && caps.data?.units.includes("milliseconds") && caps.data.operations.includes("reserve"));
  const entry = (catalog.data ?? []).find((row) => row.id === catalogId);
  const certified = Boolean(entry?.certified);
  const [protection, setProtection] = useState<ProtectionMode[]>([]);
  const hosts = useHypermeshRenterHosts(
    allowCheckout && certified && !hostedUnavailable ? catalogId : null,
    undefined,
    protection,
  );
  const rows = hosts.data ?? [];
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    setDeviceId(null);
    setRequestId(null);
  }, [catalogId]);

  return (
    <div className="space-y-6">
      <header>
        <h1>Lease</h1>
      </header>
      {allowCheckout && switching && (
        <p className="hm-muted text-sm">Waiting for tenant session</p>
      )}
      {allowCheckout && !switching && !sessionReady && (
        <p className="hm-hold text-sm">
          {switchError || CHECKOUT_NEEDS_TENANT_SESSION}{" "}
          <Link href="/dashboard/hypermesh/enroll">Get started</Link>
        </p>
      )}
      {!hostedUnavailable && <AccountingOverview />}
      {entry && <p>{entry.artifact_name} · {hostedUnavailable ? "USD checkout is currently available for hardware reservations." : hostedReady ? "Review the owner’s USD quote before paying." : "Reserve one hour from organization quota."}</p>}
      {allowCheckout && !hostedUnavailable && !(quotaReady || hostedReady) && <p>Lease quota is unavailable for this organization.</p>}
      {allowCheckout && sessionReady && entry && certified && !hostedUnavailable && (
        <>
          <ProtectionOptions
            value={protection}
            disabled={createLease.isPending || Boolean(createLease.data)}
            onChange={(value) => {
              setRequestId(null);
              setProtection(value);
              setDeviceId(null);
              createLease.reset();
            }}
          />
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : (
            <HostChooser
              disabled={createLease.isPending}
              hosts={rows}
              selectedId={deviceId}
              onSelect={id => { if (createLease.isPending) return; setDeviceId(id); setRequestId(null); createLease.reset(); }}
              catalog={entry ? [entry] : []}
              selectedCatalogId={entry?.id ?? null}
            />
          )}
          {rows.length > 0 && (
            <button
              type="button"
              className="hm-btn"
              disabled={
                createLease.isPending || createLease.isSuccess || !deviceId || !sessionReady || !(quotaReady || hostedReady)
              }
              onClick={() => {
                if (!entry.certified || !deviceId || !(quotaReady || hostedReady)) return;
                const id = requestId ?? crypto.randomUUID();
                setRequestId(id);
                createLease.mutate({
                  request_id: id,
                  kind: "p2_loaded_model",
                  catalog_id: entry.id,
                  device_id: deviceId,
                  purpose: "renter",
                  ...(protection.length
                    ? { protection_requirements: protection }
                    : {}),
                });
              }}
            >
              {hostedReady ? "Review USD lease" : "Reserve lease"}
            </button>
          )}
          {createLease.data ? (
            <>{hostedReady ? <LeasePaymentPanel leaseId={createLease.data.id} /> : <p role="status">Lease reserved. Organization usage refreshed.</p>}</>
          ) : null}
          {createLease.isError && (
            <p role="alert" className="hm-hold text-sm">
              {createLease.error.message}
            </p>
          )}
        </>
      )}
      {allowCheckout && sessionReady && entry && !certified && (
        <p className="hm-muted text-sm">{UNCERTIFIED_LEASE_COPY}</p>
      )}
      {!allowCheckout && (
        <p className="hm-muted text-sm">{checkoutHoldCopy(controls)}</p>
      )}
    </div>
  );
}
