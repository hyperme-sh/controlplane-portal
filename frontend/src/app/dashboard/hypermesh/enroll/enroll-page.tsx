"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useState } from "react";

import { useTenantSession } from "@/components/tenant-session-context";
import { useAccountMe } from "@/hooks/use-account-me";
import { useCreateApiKey } from "@/hooks/use-api-keys";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useAuthTransport } from "@/lib/auth-transport-context";
import { HYPERMESH_MARKETPLACE_TENANT_ID } from "@/lib/hypermesh-marketplace";
import { useTenant } from "@/lib/tenant-context";

export function HypermeshEnrollPage() {
  const { data: session, status } = useSession();
  const { mode } = useAuthTransport();
  const { tenantId, setTenantId } = useTenant();
  const { tokenKind, switching, switchError } = useTenantSession();
  const { data: me } = useAccountMe();
  const { data: controls, isLoading: controlsLoading } = usePortalControls();
  const createKey = useCreateApiKey();
  const [lastSecret, setLastSecret] = useState<string | null>(null);

  const signedIn =
    mode === "oidc" && status === "authenticated";
  const sessionEmail = session?.user?.email ?? me?.email ?? null;
  const onMarketplace = tenantId === HYPERMESH_MARKETPLACE_TENANT_ID;
  const tenantSessionReady = tokenKind === "tenant_session";
  const groups = (controls?.groups ?? []).map((g) => g.trim().toLowerCase());
  const holdsRenter = groups.includes("renter") || Boolean(controls?.can_checkout);
  const holdsHostOrg =
    groups.includes("host") || Boolean(controls?.can_see_host_status);
  const holdsOrgAdmin = Boolean(controls?.org_admin);

  return (
    <div className="space-y-6">
      <header>
        <h1>Get started</h1>
        <p className="hm-muted mt-1 text-sm">
          Keycloak OIDC first. Then switch the marketplace tenant so checkout
          can send a tenant-session JWT. Not a second login. Not box enroll.
        </p>
      </header>

      <section className="hm-panel" aria-labelledby="hm-enroll-oidc">
        <h2 id="hm-enroll-oidc">1. Keycloak session</h2>
        {signedIn ? (
          <p className="text-sm">
            Signed in with Panopticon Keycloak
            {sessionEmail ? (
              <>
                {" "}
                as <span className="hm-mono">{sessionEmail}</span>
              </>
            ) : (
              "."
            )}
          </p>
        ) : (
          <p className="hm-muted text-sm">
            Sign in with Keycloak on the existing login page. No password grant.
            No second Hypermesh IdP.
          </p>
        )}
        {!signedIn && (
          <div className="mt-3">
            <Link href="/login" className="hm-org-link">
              Sign in with Keycloak
            </Link>
          </div>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-wallet">
        <h2 id="hm-enroll-wallet">2. Wallet bind</h2>
        <p className="hm-muted text-sm">
          EIP-4361 SIWE bind of an address to this Keycloak user is not on this
          plane. The bind route is not in the repo. This page does not invent
          one and does not treat email as a wallet.
        </p>
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-tenant">
        <h2 id="hm-enroll-tenant">3. Marketplace tenant</h2>
        <p className="hm-muted mb-2 text-sm">
          Existing tenant. Do not POST /api/v1/tenants/. Switch uses the OIDC
          access token on POST /auth/switch-tenant with that tenant_id.
        </p>
        <p className="hm-mono mb-3 text-xs">{HYPERMESH_MARKETPLACE_TENANT_ID}</p>
        <button
          type="button"
          className="hm-btn"
          disabled={onMarketplace && tenantSessionReady}
          onClick={() => setTenantId(HYPERMESH_MARKETPLACE_TENANT_ID)}
        >
          Use marketplace tenant
        </button>
        {onMarketplace && switching && (
          <p className="hm-muted mt-2 text-sm">Switching tenant…</p>
        )}
        {onMarketplace && tenantSessionReady && (
          <p className="hm-pass mt-2 text-sm">
            Tenant session ready. Checkout will send this JWT, not the raw OIDC
            token.
          </p>
        )}
        {onMarketplace && !switching && switchError && (
          <p className="hm-fail mt-2 text-sm">{switchError}</p>
        )}
        {onMarketplace && !switching && !tenantSessionReady && !switchError && (
          <p className="hm-muted mt-2 text-sm">
            Waiting for POST /auth/switch-tenant.
          </p>
        )}
        {!onMarketplace && tenantId && (
          <p className="hm-muted mt-2 text-sm">
            Current tenant is <span className="hm-mono">{tenantId}</span>.
          </p>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-grants">
        <h2 id="hm-enroll-grants">4. Grants you hold</h2>
        <p className="hm-muted mb-2 text-sm">
          Existing portal-controls only. Host organization membership is not
          box enroll. Org admin is not the seeded network admin. No payment
          role.
        </p>
        {controlsLoading ? (
          <p className="hm-muted text-sm">Loading controls</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Grant</th>
                <th>Held</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Renter</td>
                <td className={holdsRenter ? "hm-pass" : "hm-fail"}>
                  {holdsRenter ? "yes" : "no"}
                </td>
              </tr>
              <tr>
                <td>Host organization membership</td>
                <td className={holdsHostOrg ? "hm-pass" : "hm-fail"}>
                  {holdsHostOrg ? "yes" : "no"}
                </td>
              </tr>
              <tr>
                <td>Org admin</td>
                <td className={holdsOrgAdmin ? "hm-pass" : "hm-fail"}>
                  {holdsOrgAdmin ? "yes" : "no"}
                </td>
              </tr>
            </tbody>
          </table>
        )}
        {holdsRenter && (
          <p className="hm-muted mt-2 text-xs">
            Renter already grants can_checkout, can_see_leases, and key mint.
          </p>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-key">
        <h2 id="hm-enroll-key">5. API key for CLI</h2>
        <p className="hm-muted mb-2 text-sm">
          CLI and agents use this key after the workflow. This page does not
          redirect a CLI through OIDC or SIWE.
        </p>
        {controls?.can_mint_keys ? (
          <>
            <button
              type="button"
              className="hm-btn"
              disabled={createKey.isPending || !tenantSessionReady}
              onClick={async () => {
                const res = await createKey.mutateAsync({
                  name: "renter-cli",
                  purpose: "renter",
                });
                const raw = res as {
                  api_key?: string;
                  secret_plaintext?: string;
                };
                setLastSecret(raw.api_key ?? raw.secret_plaintext ?? null);
              }}
            >
              Mint renter key
            </button>
            {lastSecret && (
              <p className="hm-mono mt-3 break-all text-xs">
                Copy now: {lastSecret}
              </p>
            )}
          </>
        ) : (
          <p className="hm-muted text-sm">
            Key mint needs the existing renter grant.
          </p>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-next">
        <h2 id="hm-enroll-next">6. Checkout</h2>
        {holdsRenter && tenantSessionReady ? (
          <p className="text-sm">
            Open the{" "}
            <Link href="/dashboard/hypermesh/renter/catalog">catalog</Link>.
            Lease checkout forwards the tenant-session Authorization header.
          </p>
        ) : (
          <p className="hm-muted text-sm">
            Catalog checkout waits until this Keycloak user is a marketplace
            tenant member and switch-tenant has minted a tenant-session JWT.
          </p>
        )}
      </section>
    </div>
  );
}
