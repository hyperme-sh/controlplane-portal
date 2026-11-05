"use client";

import { HostEnrollmentGuide } from "@/app/dashboard/hypermesh/host-enrollment-guide";
import Link from "next/link";
import { isHypermeshHostDestination } from "@/lib/auth-guard";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useTenantSession } from "@/components/tenant-session-context";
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
import { getMarketplaceTenantId } from "@/lib/hypermesh-marketplace";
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

function joinRole(raw: string | null): "renter" | "host" {
  return raw === "host" ? "host" : "renter";
}

function safeHypermeshNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/dashboard/hypermesh/") || raw.startsWith("//")) {
    return null;
  }
  if (raw.includes("\\") || raw.startsWith("/dashboard/hypermesh/enroll")) {
    return null;
  }
  return raw;
}

export function HypermeshEnrollPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const askedRole = joinRole(searchParams.get("as"));
  const nextHref = safeHypermeshNext(searchParams.get("next"));
  const { data: session, status } = useSession();
  const { mode } = useAuthTransport();
  const { tenantId, setTenantId } = useTenant();
  const { tokenKind, switching, switchError, refresh } = useTenantSession();
  const { data: controls, isLoading: controlsLoading } = usePortalControls();
  const createKey = useCreateApiKey();
  const queryClient = useQueryClient();
  const { data: marketplaceTenantId, error: marketplaceError } = useQuery({
    queryKey: ["enrollment-marketplace"],
    queryFn: getMarketplaceTenantId,
  });
  const [lastSecret, setLastSecret] = useState<string | null>(null);
  const [walletBinding, setWalletBinding] = useState<WalletBindingResponse | null>(
    null
  );
  const [walletError, setWalletError] = useState<string | null>(null);
  const [binding, setBinding] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [granting, setGranting] = useState(false);
  const [joinedHost, setJoinedHost] = useState(false);
  const [joinedRenter, setJoinedRenter] = useState(false);

  const signedIn = mode === "oidc" && status === "authenticated" && session?.authError !== "SignInRequired" && Boolean(session?.accessToken);
  const oidcToken = signedIn ? oidcAccessTokenFromSession(session) : null;
  const sessionEmail = session?.user?.email ?? null;
  const onMarketplace =
    Boolean(marketplaceTenantId) && tenantId === marketplaceTenantId;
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
      setWalletError("Sign in first. Email is not a signer.");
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

  async function onJoin(role: "renter" | "host") {
    setGrantError(null);
    if (!oidcToken) {
      setGrantError("Sign in before joining.");
      return;
    }
    if (!marketplaceTenantId) {
      setGrantError("Marketplace enrollment is unavailable.");
      return;
    }
    setGranting(true);
    try {
      const grant = await grantEnrollment(
        oidcToken,
        marketplaceTenantId,
        role === "host" ? ["renter", "host"] : undefined
      );
      persistHostOrgId(hostOrgFromGrant(grant.host));
      if (role === "host") setJoinedHost(true);
      setJoinedRenter(true);
      void queryClient.invalidateQueries({
        queryKey: portalControlsQueryKey(marketplaceTenantId),
      });
      setTenantId(marketplaceTenantId);
      refresh?.();
    } catch (err) {
      setGrantError(err instanceof Error ? err.message : "Enrollment grant failed");
    } finally {
      setGranting(false);
    }
  }

  const renterDone =
    (holdsRenter || joinedRenter) && onMarketplace && tenantSessionReady;
  const hostDone = (holdsHostOrg || joinedHost) && onMarketplace && tenantSessionReady;
  const boxHref =
    nextHref && isHypermeshHostDestination(nextHref)
      ? nextHref
      : "/dashboard/hypermesh/host/enroll";
  const catalogHref =
    nextHref && !isHypermeshHostDestination(nextHref)
      ? nextHref
      : "/dashboard/hypermesh/renter/catalog";
  const hostFirst = askedRole === "host";
  const continuationReady = (nextHref && isHypermeshHostDestination(nextHref)) ? hostDone : renterDone;
  useEffect(() => {
    if (nextHref && continuationReady) router.replace(nextHref);
  }, [nextHref, continuationReady, router]);
  const loginHref = `/login?callbackUrl=${encodeURIComponent(
    `/dashboard/hypermesh/enroll?${searchParams.toString()}`
  )}`;

  return (
    <div className="space-y-6">
      <header>
        <h1>Get started</h1>
        <p className="hm-muted mt-1 text-sm">
          You can be both a host and a renter. Joining as a host also enables
          renting. Both roles belong to Hypermesh.
        </p>
        <p className="hm-muted mt-1 text-sm">
          This is the test plane. An account created here does not move to
          production, and it can be lost when this deployment is replaced.
        </p>
      </header>

      <HostEnrollmentGuide />

      {nextHref && (
        <p role="status">Finish joining to continue to your requested page. Your host installation still requires your explicit approval.</p>
      )}
      <section className="hm-panel" aria-labelledby="hm-enroll-join">
        <h2 id="hm-enroll-join">{hostFirst ? "Host a box" : "Rent"}</h2>
        {signedIn ? (
          <p className="text-sm">
            Signed in
            {sessionEmail ? (
              <>
                {" "}
                as <span className="hm-mono">{sessionEmail}</span>
              </>
            ) : null}
            .
          </p>
        ) : (
          <p className="hm-muted text-sm">
            Sign in on the login page, then come back here to join.
          </p>
        )}
        {!signedIn && (
          <div className="mt-3">
            <Link href={loginHref} className="hm-org-link">
              Sign in
            </Link>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {hostFirst ? (
            <>
              <JoinButton
                label="Join as a host"
                disabled={!signedIn || !marketplaceTenantId || granting || hostDone}
                onClick={() => void onJoin("host")}
              />
              <JoinButton
                label="Join as a renter"
                disabled={!signedIn || !marketplaceTenantId || granting || renterDone}
                onClick={() => void onJoin("renter")}
              />
            </>
          ) : (
            <>
              <JoinButton
                label="Join as a renter"
                disabled={!signedIn || !marketplaceTenantId || granting || renterDone}
                onClick={() => void onJoin("renter")}
              />
              <JoinButton
                label="Join as a host"
                disabled={!signedIn || !marketplaceTenantId || granting || hostDone}
                onClick={() => void onJoin("host")}
              />
            </>
          )}
        </div>
        {granting && <p className="hm-muted mt-2 text-sm">Joining…</p>}
        {(grantError || marketplaceError) && (
          <p className="hm-fail mt-2 text-sm">
            {grantError || marketplaceError?.message}
            {grantError && <button className="hm-btn ml-2" onClick={() => void signIn("keycloak", { redirectTo: window.location.pathname + window.location.search })}>Sign in again</button>}
          </p>
        )}
        {onMarketplace && switching && (
          <p className="hm-muted mt-2 text-sm">Switching tenant…</p>
        )}
        {onMarketplace && tenantSessionReady && (
          <p className="hm-pass mt-2 text-sm">Tenant session ready.</p>
        )}
        {onMarketplace && !switching && switchError && (
          <p className="hm-fail mt-2 text-sm">{switchError}</p>
        )}
        {renterDone && (
          <p className="mt-3 text-sm">
            <Link href={catalogHref}>Open the catalog</Link>
          </p>
        )}
        {(joinedHost || holdsHostOrg) && (
          <p className="mt-3 text-sm">
            Host membership is not the enroll token.{" "}
            <Link href={boxHref}>Register a box</Link>
          </p>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-wallet">
        <h2 id="hm-enroll-wallet">Wallet</h2>
        <p className="hm-muted mb-2 text-sm">
          Optional. Binds one wallet to this account. Email is not a signer.
          A bind failure does not block checkout.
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
            Wallet bound to this account{" "}
            <span className="hm-mono">{walletBinding.wallet_address}</span>
          </p>
        )}
        {walletError && <p className="hm-fail mt-2 text-sm">{walletError}</p>}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-grants">
        <h2 id="hm-enroll-grants">What you hold</h2>
        <p className="hm-muted mb-2 text-sm">
          Host membership is not the box enroll token.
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
        <h2 id="hm-enroll-key">API key</h2>
        <p className="hm-muted mb-2 text-sm">
          After you join as a renter, mint a key for the CLI and your tools.
          Shown once.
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

    </div>
  );
}

function JoinButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="hm-btn" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  );
}
