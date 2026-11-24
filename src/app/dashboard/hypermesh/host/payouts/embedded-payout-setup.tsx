"use client";

import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { useTenant } from "@/lib/tenant-context";
import { useTenantSession } from "@/components/tenant-session-context";
import { connectAccessRequest, connectScope, requireConnectScope } from "@/lib/connect-access";
import type { StripeConnectInstance } from "@stripe/connect-js";

type Status = { policy?: string; activation_available?: boolean; bank_approval_required?: boolean; notice?: { kind: string; deadline: string | null; created_at: string }; publishable_key: string | null; enabled: boolean; maintenance_fenced: boolean; money_pending: boolean;
  requirements_known: boolean; requirements_count: number | null; requirements_past_due: boolean | null;
  stripe_details_reuse_available?: boolean;
  pending_grant?: { grant_id: string; purpose: string; reuse_stripe_details?: boolean } | null };

type Readiness = {
  mode: "live" | "test";
  identity: "verified" | "action_required";
  destination: "verified" | "action_required" | "pending_identity";
  schedules_confirmed: boolean | null;
  access_state: "inactive" | "active" | "paused";
  approval_current: boolean;
  location_verified: boolean;
  transfers_enabled: boolean;
  payouts_enabled: boolean;
};

export function EmbeddedPayoutSetup({ livemode = false }: { livemode?: boolean }) {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const { accessToken, tokenKind } = useTenantSession();
  const original = session?.accessToken;
  const target = useRef<HTMLDivElement>(null);
  const openedFor = useRef<string | undefined>(undefined);
  const sessionRequest = useRef<{ grant_id?: string; reuse_stripe_details?: true }>({});
  const observedScope = useRef<string | undefined>(undefined);
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState<string>();
  const [purpose, setPurpose] = useState<"onboarding" | "maintenance">();
  const [refresh, setRefresh] = useState(0);
  const [changingBankPolicy, setChangingBankPolicy] = useState(false);
  const [readiness, setReadiness] = useState<{ context: string; value: Readiness }>();
  const [checking, setChecking] = useState(false);
  const pendingApproval = useRef<{context:string; bank:string; id:string} | undefined>(undefined);
  const publishableKey = status?.publishable_key;
  const keyMatchesMode = publishableKey && (livemode ? /^pk_live_[A-Za-z0-9]+$/ : /^pk_test_[A-Za-z0-9]+$/).test(publishableKey);
  const context = `${tenantId}|${accessToken}|${original}|${tokenKind}|${publishableKey}`;

  const currentContext = useRef(context);
  currentContext.current = context;

  function openDetails(next: "onboarding" | "maintenance", reuse = false, grantId?: string) {
    setError(undefined);
    setReadiness(undefined);
    openedFor.current = context;
    sessionRequest.current = {
      ...(reuse ? { reuse_stripe_details: true } : {}),
      ...(grantId ? { grant_id: grantId } : {}),
    };
    setPurpose(next);
  }

  async function checkReadiness() {
    const opened = context;
    setChecking(true);
    setReadiness(undefined);
    setError(undefined);
    try {
      const scope = connectScope(tenantId, original);
      const value = await connectAccessRequest(scope, "native-readiness?summary=true") as Readiness;
      requireConnectScope(scope);
      if (value.mode !== (livemode ? "live" : "test")) throw new Error();
      if (currentContext.current === opened) setReadiness({ context: opened, value });
    } catch {
      if (currentContext.current === opened) setError("Payout readiness could not be checked. Try again.");
    } finally {
      if (currentContext.current === opened) setChecking(false);
    }
  }

  async function changeBankPolicy(activate: boolean) {
    const opened = context;
    setChangingBankPolicy(true); setError(undefined); setReadiness(undefined);
    try {
      const scope = connectScope(tenantId, original);
      if (activate) {
        await connectAccessRequest(scope, "access-policy/activate", {});
      } else {
        const bank = await connectAccessRequest(scope, "access-bank");
        if (currentContext.current !== opened || typeof bank.bank_id !== "string" || bank.currency !== "usd") throw new Error();
        if (pendingApproval.current?.context !== opened || pendingApproval.current.bank !== bank.bank_id) {
          pendingApproval.current = {context:opened, bank:bank.bank_id, id:crypto.randomUUID()};
        }
        await connectAccessRequest(scope, "access-bank-approval", {approval_id:pendingApproval.current.id, bank_id:bank.bank_id});
      }
      requireConnectScope(scope);
      if (currentContext.current === opened) { pendingApproval.current = undefined; setRefresh(value => value + 1); }
    } catch {
      if (currentContext.current === opened) setError("Verify your identity again and wait for account changes or payment reconciliation to finish before approving payout details.");
    } finally { if (currentContext.current === opened) setChangingBankPolicy(false); }
  }

  useEffect(() => {
    let cancelled = false;
    const scopeIdentity = `${tenantId}|${accessToken}|${original}|${tokenKind}`;
    if (observedScope.current !== scopeIdentity) {
      observedScope.current = scopeIdentity; setStatus(undefined); setChangingBankPolicy(false); pendingApproval.current = undefined;
    }
    setError(undefined);
    void (async () => {
      try {
        const scope = connectScope(tenantId, original);
        const result = await connectAccessRequest(scope, "access-status");
        if (!cancelled) setStatus(result);
      } catch { if (!cancelled) { setStatus(undefined); setError("Payout status could not be verified. Sign in again or retry later."); } }
    })();
    const timer = setInterval(() => setRefresh(value => value + 1), 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [tenantId, original, accessToken, tokenKind, refresh]);

  useEffect(() => { setChecking(false); setReadiness(undefined); }, [context, refresh]);

  useEffect(() => {
    if (!purpose) return;
    if (!status?.enabled) { setPurpose(undefined); return; }
    if (openedFor.current !== context) { setPurpose(undefined); return; }
    const options = sessionRequest.current;
    let stopped = false;
    let instance: StripeConnectInstance | undefined;
    const mount = target.current;
    let expires: ReturnType<typeof setTimeout> | undefined;
    const close = () => {
      stopped = true; if (expires) clearTimeout(expires); mount?.replaceChildren();
      // The backend fence is authoritative; logout never releases it early.
      if (instance) void instance.logout().catch(() => undefined);
    };
    const hidden = () => {
      // Stripe's sign-in popup can hide the opener while onboarding is active.
      if (!options.reuse_stripe_details && document.visibilityState === "hidden") close();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", close);
    void (async () => {
      try {
        const scope = connectScope(tenantId, original);
        if (!publishableKey || !keyMatchesMode) throw new Error();
        const { loadConnectAndInitialize } = await import("@stripe/connect-js/pure");
        if (stopped) return;
        requireConnectScope(scope);
        instance = loadConnectAndInitialize({ publishableKey, fetchClientSecret: async () => {
          if (stopped) throw new Error("Payout access closed.");
          const result = await connectAccessRequest(scope, "account-session", { purpose, ...options });
          if (stopped || typeof result.client_secret !== "string" || !result.client_secret || !(Date.parse(result.expires_at) > Date.now())) throw new Error("Payout access unavailable.");
          requireConnectScope(scope);
          if (expires) clearTimeout(expires);
          expires = setTimeout(close, Math.max(0, Date.parse(result.expires_at) - Date.now()));
          return result.client_secret;
        } });
        const component = instance.create(purpose === "onboarding" ? "account-onboarding" : "account-management");
        component.setOnLoadError(() => { if (!stopped) { setError("Stripe could not open payout details. Retry after the prior session expires."); close(); } });
        if (purpose === "onboarding" && "setOnExit" in component) component.setOnExit(() => { setPurpose(undefined); setRefresh(v => v + 1); });
        mount?.replaceChildren(component);
      } catch { if (!stopped) setError("Payout changes require a recent verified second factor and an available account. Verify your identity again or retry later."); close(); }
    })();
    return () => { document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", close); close(); };
  }, [purpose, tenantId, original, accessToken, tokenKind, context, publishableKey, keyMatchesMode, status?.enabled]);

  const canOpen = status?.enabled && keyMatchesMode && !status.money_pending && !purpose && !checking;
  const pending = status?.pending_grant;
  const activeReadiness = readiness?.context === context ? readiness.value : undefined;

  return <section className="space-y-3">
    <p>Your payout details are managed here. The platform controls payout timing.</p>
    <a href="/auth/step-up">Verify identity to change payout details</a>
    {status && status.activation_available !== false && (status.activation_available || status.policy === "embedded-api/v1") && !status.enabled && <button disabled={changingBankPolicy || status.money_pending || status.maintenance_fenced} onClick={() => void changeBankPolicy(true)}>Activate secure payout setup</button>}
    {status?.enabled && status.bank_approval_required && <p role="status">Review your bank details below, close the secure form and wait for the account-change fence to clear. Then approve those details for future payouts.</p>}
    {status?.enabled && status.bank_approval_required && <button disabled={changingBankPolicy || status.money_pending || status.maintenance_fenced || Boolean(purpose)} onClick={() => void changeBankPolicy(false)}>Approve the bank details I reviewed</button>}
    {status?.requirements_known ? <p role="status">{status.requirements_count ? `${status.requirements_count} verification requirements need attention.${status.requirements_past_due ? " Some requirements are past due." : ""}` : "No current verification requirements reported."} Complete missing details below; this status does not confirm payout readiness.</p> : <p>Verification requirements could not be confirmed.</p>}
    {status?.notice?.kind === "provider_pending" && <p role="status">Stripe is reviewing verification details. No owner action is currently requested.</p>}
    {status?.notice && !["clear", "provider_pending"].includes(status.notice.kind) && <p role="status">Payout verification needs attention ({status.notice.kind.replaceAll("_", " ")}).{status.notice.deadline ? ` Complete verification by ${new Date(status.notice.deadline).toLocaleString()}.` : " Open payout details to review the required action."}</p>}
    {status?.maintenance_fenced && <p role="status">An account change is active or awaiting reconciliation. New transfers and payouts remain paused until the server clears the maintenance fence.</p>}
    {status?.money_pending && <p role="status">A payment operation needs reconciliation before details can be changed.</p>}
    <button disabled={!canOpen || status?.maintenance_fenced} onClick={() => openDetails("onboarding")}>Complete missing payout details</button>
    {status?.stripe_details_reuse_available && <button disabled={!canOpen || status.maintenance_fenced} onClick={() => openDetails("onboarding", true)}>Use an existing Stripe account</button>}
    {pending?.purpose === "onboarding" && <button disabled={!canOpen} onClick={() => openDetails("onboarding", pending.reuse_stripe_details, pending.grant_id)}>Resume Stripe setup</button>}
    <button disabled={!canOpen || status?.maintenance_fenced} onClick={() => openDetails("maintenance")}>Update payout details</button>
    {purpose && <button onClick={() => { setPurpose(undefined); setRefresh(v => v + 1); }}>Close payout details</button>}
    <button onClick={() => setRefresh(v => v + 1)}>Refresh payout status</button>
    {status?.activation_available && <button disabled={checking || !!purpose} onClick={() => void checkReadiness()}>{checking ? "Checking payout readiness…" : "Check payout readiness"}</button>}
    {activeReadiness && <PayoutReadiness value={activeReadiness} />}
    {error && <p role="alert">{error}</p>}
    <div ref={target} />
  </section>;
}

function PayoutReadiness({ value }: { value: Readiness }) {
  let payout = "Payout readiness could not be confirmed.";
  if (value.access_state === "paused") payout = "Wait for account changes or payment reconciliation to finish.";
  else if (value.access_state === "inactive") payout = "Activate secure payout setup.";
  else if (value.identity !== "verified" || value.destination !== "verified") payout = "Complete Stripe identity and bank details.";
  else if (value.location_verified !== true) payout = "Verify your payout address.";
  else if (value.schedules_confirmed !== true) payout = "Payout scheduling needs support from Hypermesh.";
  else if (value.transfers_enabled !== true) payout = "Hypermesh has paused transfers for this environment.";
  else if (value.approval_current !== true) payout = "Review and approve your current bank details.";
  else if (value.payouts_enabled !== true) payout = "Hypermesh bank payouts are unavailable in this environment.";
  else payout = value.mode === "live" ? "USD payout setup checks passed." : "USD payout setup checks passed in TEST.";

  return <dl aria-label="Payout readiness">
    <dt>Stripe identity</dt><dd>{value.identity === "verified" ? "Verified" : "Review your identity details with Stripe."}</dd>
    <dt>Bank destination</dt><dd>{value.destination === "verified" ? "Verified" : value.destination === "pending_identity" ? "Waiting for identity verification." : "Review your default USD bank details."}</dd>
    <dt>Payouts</dt><dd>{payout}</dd>
  </dl>;
}
