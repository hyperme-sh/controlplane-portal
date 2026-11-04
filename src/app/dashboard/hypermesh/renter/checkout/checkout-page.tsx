"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ProtectionOptions } from "@/app/dashboard/hypermesh/components/protection-options";

import {
  CheckoutSummary,
  HostChooser,
  UNCERTIFIED_LEASE_COPY,
  UsdcLeasePayment,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import {
  canStartRenterCheckout,
  checkoutHoldCopy,
} from "@/app/dashboard/hypermesh/role";
import { useTenantSession } from "@/components/tenant-session-context";
import { useAccountMe } from "@/hooks/use-account-me";
import {
  useCreateHypermeshLease,
  useHypermeshCatalog,
  useHypermeshRenterHosts,
  type ProtectionMode,
} from "@/hooks/use-hypermesh";
import { useStablecoinCheckoutConfig } from "@/hooks/use-payments";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";

export function RenterCheckoutPage({ catalogId }: { catalogId: string }) {
  const params = useSearchParams();
  const failed = params.get("failed") === "1";
  const { data: me } = useAccountMe();
  const { data: controls } = usePortalControls();
  const { switching, switchError } = useTenantSession();
  const sessionReady = checkoutMayStart(getEdgeAuthSnapshot());
  const allowCheckout = canStartRenterCheckout(controls);
  const catalog = useHypermeshCatalog();
  const createLease = useCreateHypermeshLease();
  const chargeConfig = useStablecoinCheckoutConfig();
  const limits = chargeConfig.data;
  const money = (cents: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(cents / 100);
  const entry = (catalog.data ?? []).find((row) => row.id === catalogId);
  const certified = Boolean(entry?.certified);
  const [protection, setProtection] = useState<ProtectionMode[]>([]);
  const hosts = useHypermeshRenterHosts(
    allowCheckout && certified ? catalogId : null,
    undefined,
    protection,
  );
  const rows = hosts.data ?? [];
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    setDeviceId(null);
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
      {allowCheckout && <CheckoutSummary entry={entry} failed={failed} />}
      {allowCheckout &&
        limits?.currency === "usd" &&
        typeof limits.minimumChargeCents === "number" &&
        typeof limits.maximumChargeCents === "number" && (
          <p className="hm-muted text-sm">
            Stripe crypto payments accept a total of{" "}
            {money(limits.minimumChargeCents)}–
            {money(limits.maximumChargeCents)} USD per payment, including any
            applicable tax. Additional paid hours require a new priced lease.
          </p>
        )}
      {allowCheckout && sessionReady && entry && certified && (
        <>
          <ProtectionOptions
            value={protection}
            disabled={createLease.isPending || Boolean(createLease.data)}
            onChange={(value) => {
              setProtection(value);
              setDeviceId(null);
              createLease.reset();
            }}
          />
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : (
            <HostChooser
              hosts={rows}
              selectedId={deviceId}
              onSelect={setDeviceId}
              catalog={entry ? [entry] : []}
              selectedCatalogId={entry?.id ?? null}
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
                if (!entry.certified || !me?.id || !deviceId) return;
                createLease.mutate({
                  kind: "p2_loaded_model",
                  renter_user_id: me.id,
                  catalog_id: entry.id,
                  device_id: deviceId,
                  purpose: "renter",
                  ...(protection.length
                    ? { protection_requirements: protection }
                    : {}),
                });
              }}
            >
              Open USDC lease
            </button>
          )}
          {createLease.data ? (
            <UsdcLeasePayment lease={createLease.data} />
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
