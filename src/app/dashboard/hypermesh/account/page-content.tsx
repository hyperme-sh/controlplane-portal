"use client";
import { AccountClosure } from "@/components/account-closure";
import { AccountProfileDetails } from "@/components/account-profile-details";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useTenantSession } from "@/components/tenant-session-context";
import { keycloakAccountUrls, keycloakIssuerFromEnv } from "@/lib/keycloak-account";
import { publicSetting } from "@/lib/public-runtime-config";

export default function HypermeshAccountPage() {
  const { data: session, status } = useSession();
  const { data: controls, isError, isLoading, refetch } = usePortalControls();
  const { switchError, switching, tokenKind } = useTenantSession();
  const account = keycloakAccountUrls(keycloakIssuerFromEnv());
  if (status === "loading") return <p role="status">Loading your account…</p>;
  if (!session) return <Link href="/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Faccount">Sign in to Hypermesh</Link>;
  const host = controls?.groups.includes("host");
  const renter = controls?.groups.includes("renter") || controls?.can_checkout;
  return <div className="space-y-6 max-w-3xl">
    <header><h1>Your account</h1><p className="hm-muted">Your sign-in, Hypermesh memberships and account security.</p></header>
    <section className="hm-panel space-y-3">
      <h2>Signed in</h2>
      <p>{session.user?.name || session.user?.email || "Hypermesh account"}</p>
      {session.user?.name && <p>{session.user?.email}</p>}
      <p>You already have an account. There is no separate registration form to complete.</p>
      {account && <div className="flex gap-4"><a href={account.account}>Edit profile</a><a href={account.mfa}>Password and sign-in security</a></div>}
      <button className="hm-btn" onClick={() => { window.location.assign("/signout"); }}>Sign out</button>
    </section>
    {publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true" && <section className="hm-panel space-y-3">
      <h2>Tenant profile</h2>
      <AccountProfileDetails />
      <p className="hm-muted">Model preferences are unavailable in this console.</p>
    </section>}
    <section className="hm-panel space-y-3">
      <h2>Your Hypermesh activities</h2>
      <p>You can rent compute and host machines with the same account.</p>
      {switchError ? <p role="alert">We couldn’t connect your marketplace session. <Link href="/dashboard/hypermesh/enroll">Reconnect your session</Link></p>
        : switching || isLoading ? <p role="status">Loading memberships…</p>
        : tokenKind !== "tenant_session" ? <p>Select a scope to view your memberships, or <Link href="/dashboard/hypermesh/enroll">review access and enrollment</Link>.</p>
        : isError ? <p role="alert">We couldn’t load your memberships. <button onClick={() => void refetch()}>Try again</button></p>
        : !controls ? <p role="status">Loading memberships…</p>
        : <div className="flex gap-4">
          <Link href={renter ? "/dashboard/hypermesh/renter" : "/dashboard/hypermesh/enroll?as=renter"}>{renter ? "Renter dashboard" : "Join as a renter"}</Link>
          <Link href={host ? "/dashboard/hypermesh/host" : "/dashboard/hypermesh/enroll?as=host"}>{host ? "Host dashboard" : "Join as a host"}</Link>
        </div>}
    </section>
    <section className="hm-panel"><Link href="/dashboard/hypermesh/account/devices">Add another device / receive existing identity</Link></section>
    <section className="hm-panel"><h2>Privacy requests</h2><p><Link href="/privacy-requests">Request access, a portable copy, correction or deletion</Link> by email or postal mail.</p></section>
    <AccountClosure />
  </div>;
}
