"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useConnectOnboarding, useOpenConnectOnboarding, useConnectProviderAction, type ConnectProfile } from "@/hooks/use-connect-onboarding";

import { PayoutLocation } from "./payout-location";

import { usesInternalQuota } from "@/lib/public-runtime-config";
import { EmbeddedPayoutSetup } from "./embedded-payout-setup";
import { PayoutTerms } from "./payout-terms";

export function PayoutSetup({ callback }: { callback?: "return" | "refresh" }) {
  if (usesInternalQuota()) return <p>This installation uses operator-granted quota.</p>;
  return <HostedPayoutSetup callback={callback} />;
}

function HostedPayoutSetup({ callback }: { callback?: "return" | "refresh" }) {
  const status = useConnectOnboarding();
  const { data: session } = useSession();
  const live = status.data?.live_transfers_enabled === true;
  const sandboxNative = status.data?.sandbox_native_enrollment === true;
  const native = live || sandboxNative;
  const contact = status.data?.native_contact_email_required ? { email: session?.user?.email } : undefined;
  const open = useOpenConnectOnboarding(session?.accessToken, live || (sandboxNative && "test"), contact);
  const provider = useConnectProviderAction();
  const refreshed = useRef(false);
  const [legalType, setLegalType] = useState<ConnectProfile["legal_type"]>("individual");
  const [country, setCountry] = useState("US");
  const [state, setState] = useState("");
  const launch = (profile: ConnectProfile | null) => open.mutate(profile, {
    onSuccess: url => { if (url) window.location.assign(url); else void status.refetch(); },
  });
  useEffect(() => {
    if (!native && callback === "refresh" && status.authenticated && status.data?.enabled && status.data.creation_status === "bound" && status.data.access_policy === "express-probe/v1" && !refreshed.current) {
      refreshed.current = true;
      launch(null);
    }
  });
  if (!status.authenticated) return <p>Sign in and wait for your host session to be ready.</p>;
  if (status.isPending) return <p>Loading payout setup…</p>;
  if (status.isError) return <p role="alert">{status.error.message}</p>;
  if (!status.data?.enabled) return <p>Host payout setup is unavailable. Contact support if you need to start receiving payouts.</p>;
  if (status.data.access_policy === "embedded-api/v1" && (!native || status.data.creation_status === "bound")) return <section className="hm-panel"><h1>Host payout details</h1>{status.data.payout_location_enabled && <PayoutLocation />}{status.data.payout_terms_available && <PayoutTerms />}<EmbeddedPayoutSetup livemode={live} /><Link href="/dashboard/hypermesh/host">Back to host</Link></section>;
  if (status.data.creation_status === "bound" && status.data.access_policy !== "express-probe/v1") return <p role="alert">Payout access policy needs reconciliation. Contact support.</p>;
  const saved = status.data.profile;
  const admission = status.data.admission;
  const profileAllowed = Boolean(admission?.legal_types.includes(legalType) && admission.countries.includes(country) && (country !== "US" || admission.us_states.includes(state)));
  const needsReconciliation = status.data.creation_status === "reconciliation_required";
  return <section className="hm-panel space-y-4">
    <h1>Set up host payouts</h1>
    <p>{native ? "Create your Stripe account, then complete identity and bank details here." : "Complete identity and payout details with Stripe."}{!live && " This is sandbox setup."}</p>
    {callback === "return" && <p role="status">You returned from Stripe. Onboarding completion and payout eligibility have not been verified.</p>}
    {callback === "refresh" && <p role="status">Your previous link expired or was already used. A new link requires your authenticated host session.</p>}
    {status.data.payout_location_enabled && <PayoutLocation />}
    {saved ? <p>Saved profile: {saved.legal_type === "individual" ? "Individual" : saved.legal_type === "company" ? "Company" : "Sole proprietor"}, {saved.country}{saved.state ? `, ${saved.state}` : ""}. This profile cannot be replaced here.</p> : <form onSubmit={event => { event.preventDefault(); if (!profileAllowed) return; launch({ legal_type: legalType, country, state: country === "US" ? state : null }); }} className="space-y-3">
      <label className="block">Legal type<select value={legalType} onChange={event => setLegalType(event.target.value as ConnectProfile["legal_type"])}>{admission?.legal_types.map(type => <option key={type} value={type}>{type === "individual" ? "Individual" : type === "company" ? "Company" : "Sole proprietor"}</option>)}</select></label>
      <label className="block">Country code<select required value={country} onChange={event => { setCountry(event.target.value); setState(""); }}><option value="" disabled>Select country</option>{admission?.countries.map(code => <option key={code} value={code}>{code}</option>)}</select></label>
      {country === "US" && <label className="block">US state code<select required value={state} onChange={event => setState(event.target.value)}><option value="" disabled>Select state</option>{admission?.us_states.map(code => <option key={code} value={code}>{code}</option>)}</select></label>}
      <p>{status.data.payout_method === "fiat_bank" ? "Fiat bank payouts support US individuals, sole proprietors and companies in all states." : "USDC payouts support individuals and sole proprietors in supported countries; New York and Hawaii are excluded."} Choices follow your payout policy. Once submitted, your declared profile is retained.</p>
      <button type="submit" disabled={open.isPending || !profileAllowed}>{native ? "Set up Stripe account" : "Continue to Stripe"}</button>
    </form>}
    {needsReconciliation && <p role="alert">Contact support to recover this payout setup.{status.data.recovery_reference && <> Include reference <code>{status.data.recovery_reference}</code>.</>}</p>}
    {saved && !needsReconciliation && <button disabled={open.isPending} onClick={() => launch(!native && status.data.creation_status === "bound" ? null : saved)}>{native ? "Resume Stripe setup" : "Continue to Stripe"}</button>}
    {status.data.creation_status === "bound" && <div className="space-y-3">
      <button disabled={provider.isPending} onClick={() => provider.mutate("status")}>Check Stripe account status</button>
      <button disabled={provider.isPending} onClick={() => provider.mutate("dashboard-link", { onSuccess: result => { if ("url" in result) window.location.assign(result.url); } })}>Open Stripe Dashboard</button>
      {provider.data && "capability_status" in provider.data && <p>Stripe transfer capability: {provider.data.capability_status}. Identity matches the supported saved profile: {provider.data.identity_eligible ? "Yes" : "Not confirmed"}. Requirements: {provider.data.requirements_status}. Stripe sandbox verification requirements: {provider.data.kyc_status ?? "unknown"}. Checked {provider.data.observed_at}. Live transfers remain disabled.</p>}
      {provider.data && "bank_destination" in provider.data && provider.data.bank_destination && <p>Default USD bank checks: {provider.data.bank_destination.checks_passed ? "Passed" : "Not ready"}. {bankReason(provider.data.bank_destination.reason)} Checked {provider.data.bank_destination.observed_at}. Transfer readiness has not been verified.</p>}
      {provider.data && "payout_schedules" in provider.data && provider.data.payout_schedules && <p>Payout schedules: platform {provider.data.payout_schedules.context_confirmed ? provider.data.payout_schedules.platform_interval : "unknown"}; recipient {provider.data.payout_schedules.context_confirmed ? provider.data.payout_schedules.recipient_interval : "unknown"}. Checked {provider.data.payout_schedules.observed_at}. Schedule observations alone do not verify host withdrawal or schedule-editing permissions.</p>}
      {provider.isError && <p role="alert">{provider.error.message}</p>}
    </div>}
    {open.isPending && <p role="status">Opening Stripe…</p>}
    {open.isError && <p role="alert">{open.error.message}</p>}
    <Link href="/dashboard/hypermesh/host">Back to host</Link>
  </section>;
}

function bankReason(reason: string): string {
  const reasons: Record<string, string> = {
    identity_not_confirmed: "Stripe identity and transfer capability must be confirmed first.",
    account_binding_unknown: "The Stripe account could not be confirmed.",
    payouts_not_enabled: "Stripe payouts are not enabled on this account.",
    payout_requirements_not_clear: "Stripe payout requirements need attention or could not be confirmed.",
    bank_inventory_unknown: "The complete bank destination list could not be confirmed.",
    default_usd_bank_missing_or_ambiguous: "Exactly one default USD bank is required.",
    bank_not_payout_capable: "The default bank is not currently available for standard US dollar payouts.",
    bank_requirements_not_clear: "Bank verification requirements need attention or could not be confirmed.",
    superseded_observation: "A newer Stripe observation exists; check again.",
    bank_checks_passed: "The default USD bank and current payout requirements passed these checks.",
  };
  return reasons[reason] ?? "Bank destination readiness could not be confirmed.";
}
