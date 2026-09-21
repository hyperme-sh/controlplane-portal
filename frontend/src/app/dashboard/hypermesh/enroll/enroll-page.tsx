"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useTenantSession } from "@/components/tenant-session-context";
import { useAccountMe } from "@/hooks/use-account-me";
import { useCreateApiKey } from "@/hooks/use-api-keys";
import {
  portalControlsQueryKey,
  usePortalControls,
} from "@/hooks/use-portal-controls";
import { useAuthTransport } from "@/lib/auth-transport-context";
import {
  bindSiweWallet,
  grantEnrollment,
  requestSiweNonce,
  type WalletBindingResponse,
} from "@/lib/enrollment-auth";
import {
  hostOrgFromGrant,
  persistHostOrgId,
} from "@/lib/hypermesh-host-org";
import { HYPERMESH_MARKETPLACE_TENANT_ID } from "@/lib/hypermesh-marketplace";
import {
  getInjectedEthereum,
  personalSignMessage,
  requestWalletAccount,
} from "@/lib/siwe-wallet";
import { useTenant } from "@/lib/tenant-context";

function oidcAccessTokenFromSession(session: { accessToken?: string } | null): string | null {
  const token = session?.accessToken?.trim();
  return token ? token : null;
}

export function HypermeshEnrollPage() {
  const { data: session, status } = useSession();
  const { mode } = useAuthTransport();
  const { tenantId, setTenantId } = useTenant();
  const { tokenKind, switching, switchError } = useTenantSession();
  const { data: me } = useAccountMe();
  const { data: controls, isLoading: controlsLoading } = usePortalControls();
  const createKey = useCreateApiKey();
  const queryClient = useQueryClient();
  const [lastSecret, setLastSecret] = useState<string | null>(null);
  const [walletBinding, setWalletBinding] = useState<WalletBindingResponse | null>(
    null
  );
  const [walletError, setWalletError] = useState<string | null>(null);
  const [binding, setBinding] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [granting, setGranting] = useState(false);
  const [addHost, setAddHost] = useState(false);

  const signedIn = mode === "oidc" && status === "authenticated";
  const oidcToken = signedIn ? oidcAccessTokenFromSession(session) : null;
  const sessionEmail = session?.user?.email ?? me?.email ?? null;
  const onMarketplace = tenantId === HYPERMESH_MARKETPLACE_TENANT_ID;
  const tenantSessionReady = tokenKind === "tenant_session";
  const groups = (controls?.groups ?? []).map((g) => g.trim().toLowerCase());
  const holdsRenter = groups.includes("renter") || Boolean(controls?.can_checkout);
  const holdsHostOrg =
    groups.includes("host") || Boolean(controls?.can_see_host_status);
  const holdsOrgAdmin = Boolean(controls?.org_admin);
  const walletBound =
    walletBinding?.bound === true && Boolean(walletBinding.wallet_address);

  async function onBindWallet() {
    setWalletError(null);
    setWalletBinding(null);
    if (!oidcToken) {
      setWalletError("Sign in with Keycloak first. Email is not a signer.");
      return;
    }
    const eth = getInjectedEthereum();
    if (!eth) {
      setWalletError("No injected wallet. Email is not a signer.");
      return;
    }
    setBinding(true);
    try {
      const { address, chainId } = await requestWalletAccount(eth);
      const nonce = await requestSiweNonce(oidcToken, address, chainId);
      const signature = await personalSignMessage(eth, address, nonce.message);
      const bound = await bindSiweWallet(oidcToken, nonce.message, signature);
      if (bound.bound === true && bound.wallet_address) {
        setWalletBinding(bound);
      } else {
        setWalletError("Bind did not confirm.");
      }
    } catch (err) {
      setWalletBinding(null);
      setWalletError(err instanceof Error ? err.message : "Wallet bind failed");
    } finally {
      setBinding(false);
    }
  }

  async function onUseMarketplaceTenant() {
    setGrantError(null);
    if (oidcToken) {
      setGranting(true);
      try {
        const grant = await grantEnrollment(
          oidcToken,
          HYPERMESH_MARKETPLACE_TENANT_ID,
          addHost ? ["renter", "host"] : undefined
        );
        persistHostOrgId(hostOrgFromGrant(grant.host));
        void queryClient.invalidateQueries({
          queryKey: portalControlsQueryKey(HYPERMESH_MARKETPLACE_TENANT_ID),
        });
      } catch (err) {
        setGrantError(err instanceof Error ? err.message : "Enrollment grant failed");
      } finally {
        setGranting(false);
      }
    }
    setTenantId(HYPERMESH_MARKETPLACE_TENANT_ID);
  }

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
        <p className="hm-muted mb-2 text-sm">
          EIP-4361 SIWE binds one wallet to this Keycloak person. Not a second
          login. Email is not a signer. Not crypto checkout. A bind failure
          does not block checkout.
        </p>
        <button
          type="button"
          className="hm-btn"
          disabled={!signedIn || binding || walletBound}
          onClick={() => void onBindWallet()}
        >
          Bind wallet
        </button>
        {binding && <p className="hm-muted mt-2 text-sm">Binding wallet…</p>}
        {walletBound && walletBinding && (
          <p className="hm-pass mt-2 text-sm">
            Wallet bound to this Keycloak person{" "}
            <span className="hm-mono">{walletBinding.wallet_address}</span>
          </p>
        )}
        {walletError && <p className="hm-fail mt-2 text-sm">{walletError}</p>}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-tenant">
        <h2 id="hm-enroll-tenant">3. Marketplace tenant</h2>
        <p className="hm-muted mb-2 text-sm">
          Existing tenant. Do not POST /api/v1/tenants/. Grant writes
          membership, then switch uses the OIDC access token on POST
          /auth/switch-tenant with that tenant_id. Omitting held_roles grants
          renter.
        </p>
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={addHost}
            onChange={(e) => setAddHost(e.target.checked)}
          />
          Also add host organization membership
        </label>
        <button
          type="button"
          className="hm-btn"
          disabled={granting || (onMarketplace && tenantSessionReady)}
          onClick={() => void onUseMarketplaceTenant()}
        >
          Use marketplace tenant
        </button>
        {granting && (
          <p className="hm-muted mt-2 text-sm">Granting marketplace membership…</p>
        )}
        {grantError && <p className="hm-fail mt-2 text-sm">{grantError}</p>}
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
        {!onMarketplace && tenantId ? (
          <p className="hm-muted mt-2 text-sm">
            A different tenant is selected. Use marketplace tenant to switch.
          </p>
        ) : null}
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

      {(addHost || holdsHostOrg) && (
        <section className="hm-panel" aria-labelledby="hm-enroll-box">
          <h2 id="hm-enroll-box">For the box</h2>
          <p className="hm-muted mb-2 text-sm">
            Host membership is not the enroll token. Register the box next.
            The tenant id and token live on host enroll, not this page.
          </p>
          <p>
            <Link href="/dashboard/hypermesh/host/enroll">Register a box</Link>
          </p>
        </section>
      )}
    </div>
  );
}
