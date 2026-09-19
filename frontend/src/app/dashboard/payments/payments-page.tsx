"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCreateCryptoBudget,
  useCryptoBudget,
} from "@/hooks/use-payment-budget";
import {
  consumePendingCheckoutBillingId,
  useBillingRecord,
  useBillingRecords,
  useCreateStripeCheckout,
  useCreateUsageRecord,
} from "@/hooks/use-payments";
import { getGatewayAuthSnapshot } from "@/lib/gateway-openapi";
import { getStripePublishableKey } from "@/lib/service-urls";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";
import { useTenant } from "@/lib/tenant-context";

export function PaymentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { tenantId } = useTenant();
  const checkoutReturn = searchParams.get("checkout");
  const [returnState, setReturnState] = useState<"success" | "canceled" | null>(
    null
  );
  const [returnedBillingId, setReturnedBillingId] = useState<string | null>(
    null
  );
  const [budgetId, setBudgetId] = useState("");

  const { data: records, isLoading: recordsLoading } = useBillingRecords();
  const {
    data: returnedRecord,
    isError: returnedRecordError,
  } = useBillingRecord(returnedBillingId);
  const { data: budget, isLoading } = useCryptoBudget(
    budgetId.trim() || null
  );
  const create = useCreateCryptoBudget();
  const checkout = useCreateStripeCheckout();
  const usage = useCreateUsageRecord();
  const publishableKey = getStripePublishableKey();
  const sessionReady = checkoutMayStart(getGatewayAuthSnapshot());

  useEffect(() => {
    if (checkoutReturn !== "success" && checkoutReturn !== "canceled") {
      return;
    }
    if (!tenantId) return;
    setReturnState(checkoutReturn);
    const pending = consumePendingCheckoutBillingId(tenantId);
    if (pending) setReturnedBillingId(pending);
    router.replace("/dashboard/payments");
  }, [checkoutReturn, router, tenantId]);

  const items = records?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Payments &amp; budgets</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Stripe Checkout, recurring invoices, and usage records come from
          payment-service. Crypto budgets stay a ledger envelope (pubkey only —
          not a funded wallet). Stripe Connect is not implemented.
        </p>
      </div>

      {returnState === "success" ? (
        <p className="rounded-md border border-green-700/40 bg-green-950/20 px-3 py-2 text-sm">
          Returned from Stripe Checkout
          {returnedRecord
            ? ` — billing ${returnedRecord.id} is ${returnedRecord.status}.`
            : returnedRecordError
              ? ` — could not load billing ${returnedBillingId} for this tenant.`
              : returnedBillingId
                ? ` — loading billing ${returnedBillingId}…`
                : "."}
        </p>
      ) : null}
      {returnState === "canceled" ? (
        <p className="rounded-md border border-amber-700/40 bg-amber-950/20 px-3 py-2 text-sm">
          Checkout canceled. The billing record stays pending until a webhook
          marks it succeeded.
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Stripe Checkout</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Starts a Checkout Session for the current tenant, then returns here.
            Requires a tenant-session JWT after switch-tenant. Secret and
            webhook keys stay on payment-service.
            {publishableKey
              ? ` Browser publishable key is set (${publishableKey.slice(0, 12)}…).`
              : " Optional NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is unset (hosted Checkout does not need it)."}
          </p>
          {!sessionReady ? (
            <p className="text-sm text-destructive">
              {CHECKOUT_NEEDS_TENANT_SESSION}
            </p>
          ) : null}
          <CheckoutForm
            pending={checkout.isPending}
            disabled={!sessionReady}
            onStart={async (body) => {
              const data = await checkout.mutateAsync(body);
              if (!data.checkout_url) {
                throw new Error(
                  "Checkout response missing checkout_url (Stripe hosted URL)"
                );
              }
              window.location.href = data.checkout_url;
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent billing records</CardTitle>
        </CardHeader>
        <CardContent>
          {recordsLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No billing records for this tenant yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Amount</th>
                    <th className="py-2 pr-3 font-medium">Type</th>
                    <th className="py-2 pr-3 font-medium">Record</th>
                    <th className="py-2 font-medium">Stripe ref</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        row.id === returnedBillingId
                          ? "bg-muted/50"
                          : undefined
                      }
                    >
                      <td className="py-2 pr-3">{row.status}</td>
                      <td className="py-2 pr-3">
                        {row.amount != null
                          ? `${row.amount} ${row.currency}`
                          : `— ${row.currency}`}
                      </td>
                      <td className="py-2 pr-3">{row.payment_type}</td>
                      <td className="py-2 pr-3 font-mono text-xs">{row.id}</td>
                      <td className="py-2 font-mono text-xs">
                        {stripeRef(row)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Record usage</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-3 text-sm text-muted-foreground">
            Writes an internal <code>usage_meter</code> billing record against an
            existing Checkout or subscription commitment. If you pass a meter
            event name and the commitment has a Stripe customer id, payment-service
            also posts a Stripe Billing meter event. This is not Stripe meter
            catalog setup.
          </p>
          <UsageForm
            pending={usage.isPending}
            onRecord={async (body) => {
              await usage.mutateAsync(body);
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lookup budget</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              placeholder="Budget UUID"
              value={budgetId}
              onChange={(e) => setBudgetId(e.target.value)}
              className="max-w-md"
            />
          </div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : budget ? (
            <pre className="rounded-md border bg-muted/40 p-3 text-xs">
              {JSON.stringify(budget, null, 2)}
            </pre>
          ) : (
            <p className="text-sm text-muted-foreground">
              Enter a budget id to load.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create crypto budget (dev)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Generates a Solana keypair, stores the owner pubkey, and discards
            the secret. This is a ceiling ledger, not an on-chain wallet.
          </p>
          <CreateBudgetForm
            onCreate={(body) => create.mutateAsync(body)}
            pending={create.isPending}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function CheckoutForm({
  onStart,
  pending,
  disabled = false,
}: {
  onStart: (body: {
    priceId: string;
    mode: "payment" | "subscription";
  }) => Promise<unknown>;
  pending: boolean;
  disabled?: boolean;
}) {
  const [priceId, setPriceId] = useState("");
  const [mode, setMode] = useState<"payment" | "subscription">("payment");

  return (
    <div className="space-y-3 max-w-md">
      <div>
        <Label htmlFor="price">Stripe price id</Label>
        <Input
          id="price"
          placeholder="price_…"
          value={priceId}
          onChange={(e) => setPriceId(e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="mode">Mode</Label>
        <select
          id="mode"
          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
          value={mode}
          onChange={(e) =>
            setMode(e.target.value as "payment" | "subscription")
          }
        >
          <option value="payment">payment (one-time)</option>
          <option value="subscription">subscription (Stripe Checkout)</option>
        </select>
        <p className="mt-1 text-xs text-muted-foreground">
          Marketplace one-time, subscription, and usage purchases verify the
          billing record from this Checkout. Recurring invoices arrive as
          invoice.paid rows. Usage metering is an internal billing record that
          can also post a Stripe meter event.
        </p>
      </div>
      <Button
        type="button"
        disabled={pending || disabled || !priceId.trim()}
        onClick={() =>
          onStart({
            priceId: priceId.trim(),
            mode,
          })
        }
      >
        Start Stripe Checkout
      </Button>
    </div>
  );
}

function stripeRef(row: {
  stripe_session_id?: string | null;
  stripe_subscription_id?: string | null;
  extra_metadata?: Record<string, unknown>;
}): string {
  const meta = row.extra_metadata ?? {};
  const invoice =
    (typeof meta.invoice_id === "string" && meta.invoice_id) ||
    (typeof meta.stripe_invoice_id === "string" && meta.stripe_invoice_id);
  const usageId =
    typeof meta.usage_identifier === "string" ? meta.usage_identifier : null;
  return (
    invoice ||
    row.stripe_session_id ||
    usageId ||
    row.stripe_subscription_id ||
    "—"
  );
}

function UsageForm({
  onRecord,
  pending,
}: {
  onRecord: (body: {
    commitmentBillingRecordId: string;
    quantity: number;
    eventName?: string;
    identifier?: string;
  }) => Promise<unknown>;
  pending: boolean;
}) {
  const [commitmentId, setCommitmentId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [eventName, setEventName] = useState("");

  return (
    <div className="space-y-3 max-w-md">
      <div>
        <Label htmlFor="commit">Commitment billing record id</Label>
        <Input
          id="commit"
          placeholder="uuid from Checkout or subscription"
          value={commitmentId}
          onChange={(e) => setCommitmentId(e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="qty">Quantity</Label>
        <Input
          id="qty"
          type="number"
          min={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="meter">Stripe meter event name (optional)</Label>
        <Input
          id="meter"
          placeholder="leave blank for internal record only"
          value={eventName}
          onChange={(e) => setEventName(e.target.value)}
        />
      </div>
      <Button
        type="button"
        disabled={pending || !commitmentId.trim() || Number(quantity) < 1}
        onClick={() =>
          onRecord({
            commitmentBillingRecordId: commitmentId.trim(),
            quantity: Number(quantity),
            eventName: eventName.trim() || undefined,
          })
        }
      >
        Record usage
      </Button>
    </div>
  );
}

function CreateBudgetForm({
  onCreate,
  pending,
}: {
  onCreate: (body: {
    mint_pubkey: string;
    ceiling_lamports: number;
    label?: string | null;
  }) => Promise<unknown>;
  pending: boolean;
}) {
  const [mint, setMint] = useState(
    "So11111111111111111111111111111111111111112"
  );
  const [ceiling, setCeiling] = useState("1000000");
  const [label, setLabel] = useState("dev");

  return (
    <div className="space-y-3 max-w-md">
      <div>
        <Label htmlFor="mint">Mint pubkey</Label>
        <Input id="mint" value={mint} onChange={(e) => setMint(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="ceil">Ceiling lamports</Label>
        <Input
          id="ceil"
          type="number"
          value={ceiling}
          onChange={(e) => setCeiling(e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="lbl">Label</Label>
        <Input id="lbl" value={label} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <Button
        type="button"
        disabled={pending}
        onClick={() =>
          onCreate({
            mint_pubkey: mint,
            ceiling_lamports: Number(ceiling),
            label,
          })
        }
      >
        Create
      </Button>
    </div>
  );
}
