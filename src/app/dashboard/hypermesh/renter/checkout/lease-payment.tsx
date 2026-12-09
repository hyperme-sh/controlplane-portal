"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { loadStripe } from "@stripe/stripe-js/pure";
import type { Stripe, StripeCardElement } from "@stripe/stripe-js";
import { useLeaseCheckout } from "@/hooks/use-lease-checkout";
import { leaseAcceptsCard, paymentLabel, type CardBillingAddress, type CardPayment } from "@/lib/lease-checkout";

type PaymentAccess = ReturnType<typeof useLeaseCheckout>;
type CardQuote = CardPayment & {
  client_secret: string;
  publishable_key: string;
  total_cents: number;
  tax_cents: number;
};

function usableQuote(payment: CardPayment): payment is CardQuote {
  const fee = payment.platform_fee_cents ?? 0;
  return payment.status === "pending"
    && /^pi_[A-Za-z0-9]+$/.test(payment.payment_intent_id ?? "")
    && typeof payment.client_secret === "string"
    && payment.client_secret.startsWith(`${payment.payment_intent_id}_secret_`)
    && /^pk_(test|live)_[A-Za-z0-9]+$/.test(payment.publishable_key ?? "")
    && [payment.amount_cents, fee, payment.tax_cents, payment.total_cents]
      .every(value => typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
    && payment.total_cents === payment.amount_cents + fee + payment.tax_cents!;
}

const addressFields = [
  ["line1", "Address", "billing address-line1"],
  ["line2", "Apartment or suite", "billing address-line2"],
  ["city", "City", "billing address-level2"],
  ["state", "State (two letters)", "billing address-level1"],
  ["postal_code", "ZIP code", "billing postal-code"],
] as const;

function dollars(cents: number) {
  return `USD ${(cents / 100).toFixed(2)}`;
}

function CardPaymentForm({ payment }: { payment: PaymentAccess }) {
  const [quote, setQuote] = useState<CardQuote>();
  const [ready, setReady] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string>();
  const cardHost = useRef<HTMLDivElement>(null);
  const card = useRef<{stripe: Stripe; element: StripeCardElement} | null>(null);
  const frozen = useRef<{address: CardBillingAddress; token: string | null} | null>(null);
  const active = useRef(true);
  const busy = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (!quote) return;
    let disposed = false;
    let element: StripeCardElement | undefined;
    setReady(false);
    void loadStripe(quote.publishable_key).then(stripe => {
      if (disposed || !cardHost.current) return;
      if (!stripe) throw new Error("Stripe could not be loaded.");
      element = stripe.elements().create("card", {hidePostalCode: true});
      element.on("change", event => {
        if (!disposed) setReady(event.complete);
      });
      element.mount(cardHost.current);
      card.current = {stripe, element};
    }).catch(() => {
      if (!disposed) setError("Card entry could not be loaded. Cancel and try again.");
    });
    return () => {
      disposed = true;
      card.current = null;
      element?.destroy();
    };
  }, [quote]);

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const values = new FormData(event.currentTarget);
    const field = (name: string) => String(values.get(name) ?? "").trim();
    const address: CardBillingAddress = {
      line1: field("line1"), line2: field("line2"), city: field("city"),
      state: field("state").toUpperCase(), postal_code: field("postal_code"), country: "US",
    };
    busy.current = true;
    setError(undefined);
    try {
      const token = payment.currentAuthorization().accessToken;
      const result = await payment.pay.mutateAsync(address);
      if (!active.current) return;
      if (!result.client_secret && result.payment_intent_id) {
        setWaiting(true);
        void payment.refreshPayment();
      } else if (usableQuote(result)) {
        frozen.current = {address, token};
        setQuote(result);
      } else {
        throw new Error("Payment did not return a complete card quote.");
      }
    } catch (cause) {
      if (active.current) setError(cause instanceof Error ? cause.message : "Could not prepare payment.");
    } finally {
      busy.current = false;
      payment.pay.reset();
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !quote || !card.current || !frozen.current || !ready) return;
    busy.current = true;
    setConfirming(true);
    setError(undefined);
    try {
      if (payment.currentAuthorization().accessToken !== frozen.current.token) {
        throw new Error("Payment authorization changed. Cancel and try again.");
      }
      const {stripe, element} = card.current;
      const result = await stripe.confirmCardPayment(quote.client_secret, {
        payment_method: {card: element, billing_details: {address: frozen.current.address}},
      });
      if (!active.current) return;
      if (result.error) {
        setError(result.error.message ?? "The card payment was interrupted. Try again.");
        void payment.status.refetch();
        return;
      }
      setWaiting(true);
      setQuote(undefined);
      frozen.current = null;
      void payment.refreshPayment();
    } catch (cause) {
      if (active.current) setError(cause instanceof Error ? cause.message : "Could not confirm card payment.");
    } finally {
      busy.current = false;
      if (active.current) setConfirming(false);
    }
  }

  if (waiting) return <p role="status">Waiting for Payment to confirm the charge.</p>;
  return <>
    {quote ? <form className="space-y-3" onSubmit={confirm}>
      <dl>
        <dt>Lease price</dt><dd>{dollars(quote.amount_cents)}</dd>
        {quote.platform_fee_cents !== undefined && <><dt>Platform fee</dt><dd>{dollars(quote.platform_fee_cents)}</dd></>}
        <dt>Sales tax</dt><dd>{dollars(quote.tax_cents)}</dd>
        <dt>Total</dt><dd>{dollars(quote.total_cents)}</dd>
      </dl>
      <div aria-label="Card details" ref={cardHost} />
      <button type="submit" className="hm-btn" disabled={!ready || confirming}>Pay {dollars(quote.total_cents)}</button>
      <button type="button" disabled={confirming} onClick={() => {
        setQuote(undefined);
        frozen.current = null;
        setError(undefined);
      }}>Cancel card entry</button>
    </form> : <form className="space-y-3" onSubmit={prepare}>
      <fieldset disabled={payment.pay.isPending}>
        <legend>US billing address</legend>
        {addressFields.map(([name, label, autoComplete]) => <label className="block" key={name}>
          {label}
          <input name={name} autoComplete={autoComplete} required={name !== "line2"}
            maxLength={name === "state" ? 2 : 200} pattern={name === "state" ? "[A-Za-z]{2}" : undefined} />
        </label>)}
      </fieldset>
      <button type="submit" className="hm-btn" disabled={payment.pay.isPending}>Review payment</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </>;
}

export function LeasePaymentPanel({leaseId}: {leaseId: string}) {
  const payment = useLeaseCheckout(leaseId);
  const {scope, enabled, status} = payment;
  if (!enabled) return <p>Card payments are unavailable for this organization.</p>;
  if (status.isError) return <p role="alert">Payment status could not be loaded. <button onClick={() => void status.refetch()}>Retry payment status</button></p>;
  const row = status.data;
  if (!row) return <p role="status">Loading payment status…</p>;
  const label = paymentLabel(row);
  return <section aria-label="Lease payment" className="hm-panel space-y-3">
    <h2>Lease payment</h2><p role="status">{label}</p>
    {label === "Refunded" && <p>Payment reports this lease as refunded.</p>}
    {label === "Failed" && <p>The lease did not complete. Check Payment for refund status.</p>}
    {leaseAcceptsCard(row) && <CardPaymentForm key={JSON.stringify([
      scope.tenantId, scope.organizationId, scope.subject, row.id, row.billing_record_id,
    ])} payment={payment} />}
    <button onClick={() => void status.refetch()}>Refresh payment status</button>
  </section>;
}
