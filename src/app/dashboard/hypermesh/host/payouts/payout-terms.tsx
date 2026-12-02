"use client";

import { useId } from "react";
import { useTenantSession } from "@/components/tenant-session-context";
import { useTenant } from "@/lib/tenant-context";
import { useHostPayoutTerms } from "@/hooks/use-connect-onboarding";

export function PayoutTerms() {
  const { tenantId } = useTenant();
  const { accessToken } = useTenantSession();
  return <PayoutTermsForm key={`${tenantId}|${accessToken}`} />;
}

function PayoutTermsForm() {
  const { terms, save } = useHostPayoutTerms(useId());
  if (terms.isPending) return <p role="status">Loading host payout terms…</p>;
  if (terms.isError || !terms.data) return <div>
    <p role="alert">Host payout terms could not be loaded.</p>
    <button type="button" onClick={() => void terms.refetch()}>Try again</button>
  </div>;

  const current = terms.data;
  return <section className="space-y-2">
    <h2>Host payout terms</h2>
    {current.accepted ? <>
      <p role="status">You accepted the payout terms for this account.</p>
      {current.skip_cycle && <p>Skipping the payout scheduled for {current.skip_cycle}.</p>}
      <button type="button" disabled={save.isPending}
        onClick={() => save.mutate({ terms: current, action: current.skip_cycle ? "resume" : "skip" })}>
        {current.skip_cycle ? "Take the next eligible payout" : "Skip the next payout"}
      </button>
    </> : <>
      <p>Stripe account <code>{current.recipient_account_id}</code></p>
      <p>{current.terms_text}</p>
      <p>Version {current.terms_version}</p>
      <button type="button" disabled={save.isPending} onClick={() => save.mutate({ terms: current })}>Accept payout terms</button>
    </>}
    {save.isError && <p role="alert">{save.error.message}</p>}
  </section>;
}
