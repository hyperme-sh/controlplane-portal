"use client";

import { serviceFetch } from "@/lib/service-connectivity";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useTenant } from "@/lib/tenant-context";
import { useTenantSession } from "@/components/tenant-session-context";
import { connectScope, requireConnectScope } from "@/lib/connect-access";
import { getPaymentServiceBaseUrl } from "@/lib/service-urls";
import { AddressFields, emptyUSAddress, type PostalAddress } from "@/components/verification/address-fields";

export function PayoutLocation() {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const { accessToken } = useTenantSession();
  const context = `${tenantId}|${accessToken}|${session?.accessToken}`;
  return <LocationForm key={context} tenant={tenantId} original={session?.accessToken} />;
}

function LocationForm({ tenant, original }: { tenant: string | null; original?: string }) {
  const [address, setAddress] = useState<PostalAddress>(emptyUSAddress);
  const [result, setResult] = useState<{ county: string; expires: number; matched: boolean }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), Math.max(0, result.expires * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [result]);
  function change(value: PostalAddress) { generation.current++; setAddress(value); setResult(undefined); setMessage(""); setBusy(false); }
  async function verify() {
    const ticket = ++generation.current;
    setBusy(true); setResult(undefined); setMessage("");
    try {
      const scope = connectScope(tenant, original);
      const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}/api/v1/payments/connect/payout-location`, {
        method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${scope.bearer}`, "X-Tenant-ID": scope.tenant, "X-Auth-Session-Token": scope.original, "Content-Type": "application/json" }, body: JSON.stringify(address),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      requireConnectScope(scope);
      if (ticket !== generation.current) return;
      if (data.provider !== "smarty" || data.purpose !== "payout-postal-location" || data.status !== "verified" || !/^\d{5}$/.test(data.county_fips) || !Number.isInteger(data.expires_at) || data.expires_at <= Date.now()/1000 || data.expires_at > Date.now()/1000+300) throw new Error();
      setResult({ county: data.county_fips, expires: data.expires_at, matched: data.recipient_address_matched === true });
    } catch { if (ticket === generation.current) setMessage("The address could not be verified. Check the address and unit, or try again later."); }
    finally { if (ticket === generation.current) setBusy(false); }
  }
  return <form className="space-y-3" onSubmit={event => { event.preventDefault(); void verify(); }}>
    <h3>US payout address</h3>
    <p>Check the postal location for your payout details. This does not establish tax residency or replace Stripe verification.</p>
    <AddressFields original={original} value={address} onChange={change} />
    <button type="submit" disabled={busy}>Verify payout address</button>
    {result && <p role="status">Postal location verified. County FIPS: {result.county}. {result.matched ? "This address matches the Stripe payout account." : "Complete or correct your Stripe payout address, then verify again to match the account."}</p>}
    {message && <p role="alert">{message}</p>}
  </form>;
}
