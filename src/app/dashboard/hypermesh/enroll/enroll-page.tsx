"use client";

import Link from "next/link";
import { isHypermeshHostDestination, safeHypermeshNext } from "@/lib/auth-guard";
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
import { grantEnrollment } from "@/lib/enrollment-auth";
import {
  hostOrgFromGrant,
  persistHostOrgId,
} from "@/lib/hypermesh-host-org";
import { getMarketplaceTenantId } from "@/lib/hypermesh-marketplace";
import { publicSetting } from "@/lib/public-runtime-config";
import { useTenant } from "@/lib/tenant-context";

function oidcAccessTokenFromSession(session: { accessToken?: string } | null): string | null {
  const token = session?.accessToken?.trim();
  return token ? token : null;
}

function joinRole(raw: string | null): "renter" | "host" {
  return raw === "host" ? "host" : "renter";
}

export function HypermeshEnrollPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const isTestPlane = publicSetting("NEXT_PUBLIC_KEYCLOAK_ISSUER") === "https://auth.test.hyperme.sh/realms/controlplane";
  const askedRole = joinRole(searchParams.get("as"));
  const nextHref = safeHypermeshNext(searchParams.get("next"));
  const { data: session, status } = useSession();
  const { mode } = useAuthTransport();
  const { tenantId, setTenantId } = useTenant();
  const { tokenKind, switching, switchError, refresh } = useTenantSession();
  const { data: tenantControls, isLoading: controlsLoading } = usePortalControls();
  const createKey = useCreateApiKey();
  const queryClient = useQueryClient();
  const { data: marketplaceTenantId, error: marketplaceError } = useQuery({
    queryKey: ["enrollment-marketplace"],
    queryFn: getMarketplaceTenantId,
  });
  const [lastSecret, setLastSecret] = useState<string | null>(null);
  const [grantError, setGrantError] = useState<{ message: string; retrySignIn: boolean } | null>(null);
  const [granting, setGranting] = useState(false);
  const [joinedHost, setJoinedHost] = useState(false);
  const [joinedRenter, setJoinedRenter] = useState(false);

  const signedIn = mode === "oidc" && status === "authenticated" && session?.authError !== "SignInRequired" && Boolean(session?.accessToken);
  const oidcToken = signedIn ? oidcAccessTokenFromSession(session) : null;
  const sessionEmail = session?.user?.email ?? null;
  const onMarketplace =
    Boolean(marketplaceTenantId) && tenantId === marketplaceTenantId;
  const marketplaceReady = onMarketplace && tokenKind === "tenant_session";
  const controls = marketplaceReady ? tenantControls : undefined;
  const groups = (controls?.groups ?? []).map((g) => g.trim().toLowerCase());
  const holdsRenter = groups.includes("renter") || Boolean(controls?.can_checkout);
  const holdsHostOrg =
    groups.includes("host") || Boolean(controls?.can_see_host_status);
  const holdsOrgAdmin = Boolean(controls?.org_admin);
  async function onJoin(role: "renter" | "host") {
    setGrantError(null);
    if (!oidcToken) {
      setGrantError({ message: "Sign in before joining.", retrySignIn: true });
      return;
    }
    if (!marketplaceTenantId) {
      setGrantError({ message: "Marketplace enrollment is unavailable.", retrySignIn: false });
      return;
    }
    setGranting(true);
    try {
      const grant = await grantEnrollment(
        oidcToken,
        marketplaceTenantId,
        role === "host" ? ["renter", "host"] : ["renter"]
      );
      const granted = (name: "host" | "renter") =>
        Array.isArray(grant?.granted) && Array.isArray(grant.refused) &&
        grant.granted.includes(name) && !grant.refused.includes(name);
      if (!granted(role)) {
        const renterGranted = role === "host" && granted("renter");
        const message = role === "host"
          ? "Host access was not granted for this account."
          : "Renter access was not granted for this account.";
        setGrantError({
          message: renterGranted ? message + " Renter access was granted." : message,
          retrySignIn: false,
        });
        if (renterGranted) {
          // A partial grant changes permissions but must not switch the selected tenant.
          void queryClient.invalidateQueries({ queryKey: portalControlsQueryKey(marketplaceTenantId) });
          if (onMarketplace) refresh?.();
        }
        return;
      }
      if (role === "host") {
        persistHostOrgId(hostOrgFromGrant(grant.host));
        setJoinedHost(true);
      }
      if (granted("renter")) setJoinedRenter(true);
      void queryClient.invalidateQueries({
        queryKey: portalControlsQueryKey(marketplaceTenantId),
      });
      setTenantId(marketplaceTenantId);
      refresh?.();
    } catch (err) {
      setGrantError({ message: err instanceof Error ? err.message : "Enrollment grant failed", retrySignIn: true });
    } finally {
      setGranting(false);
    }
  }

  const renterDone =
    (holdsRenter || joinedRenter) && marketplaceReady;
  const hostDone = (holdsHostOrg || joinedHost) && marketplaceReady;
  const hostDestination = nextHref !== null && isHypermeshHostDestination(nextHref);
  const boxHref = hostDestination ? nextHref : "/dashboard/hypermesh/host/enroll";
  const hostFirst = askedRole === "host";
  const continuationReady = !granting && !grantError && (hostDestination ? hostDone : renterDone);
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
        {isTestPlane && (
          <p className="hm-muted mt-1 text-sm">
            This is the test plane. An account created here does not move to
            production, and it can be lost when this deployment is replaced.
          </p>
        )}
      </header>

      {nextHref && (
        <p role="status">
          Finish joining to continue to your requested page.
          {hostDestination && " Your host installation still requires your explicit approval."}
        </p>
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
          <p role="alert" className="hm-fail mt-2 text-sm">
            {grantError?.message || marketplaceError?.message}
            {grantError?.retrySignIn && <button className="hm-btn ml-2" onClick={() => void signIn("keycloak", { redirectTo: window.location.pathname + window.location.search })}>Sign in again</button>}
          </p>
        )}
        {onMarketplace && switching && (
          <p className="hm-muted mt-2 text-sm">Switching tenant…</p>
        )}
        {marketplaceReady && (
          <p className="hm-pass mt-2 text-sm">Tenant session ready.</p>
        )}
        {onMarketplace && !switching && switchError && (
          <p className="hm-fail mt-2 text-sm">{switchError}</p>
        )}
        {renterDone && (
          <p className="mt-3 text-sm">
            <Link href="/dashboard/hypermesh/renter/catalog">Open the catalog</Link>
          </p>
        )}
        {hostDone && (
          <p className="mt-3 text-sm">
            <Link href={boxHref}>Enroll a host</Link>
          </p>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-enroll-grants">
        <h2 id="hm-enroll-grants">What you hold</h2>
        {!marketplaceReady ? (
          <p className="hm-muted text-sm">Marketplace permissions appear after you connect to the marketplace.</p>
        ) : controlsLoading ? (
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

      {!hostFirst && <section className="hm-panel" aria-labelledby="hm-enroll-key">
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
              disabled={createKey.isPending}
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
      </section>}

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
