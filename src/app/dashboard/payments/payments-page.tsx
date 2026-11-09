"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCreateCryptoBudget,
  useCryptoBudget,
} from "@/hooks/use-payment-budget";
import {
  useBillingRecords,
  useCreateUsageRecord,
} from "@/hooks/use-payments";

export function PaymentsPage() {
  const [commitmentId, setCommitmentId] = useState("");
  const [budgetId, setBudgetId] = useState("");

  const { data: records, isLoading: recordsLoading } = useBillingRecords();
  const { data: budget, isLoading } = useCryptoBudget(
    budgetId.trim() || null
  );
  const create = useCreateCryptoBudget();
  const usage = useCreateUsageRecord();

  const items = records?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Payments &amp; budgets</h1>

      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your billing records</CardTitle>
        </CardHeader>
        <CardContent>
          {recordsLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No billing records yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Amount</th>
                    <th className="py-2 pr-3 font-medium">Type</th>
                    <th scope="col"><span className="sr-only">Usage</span></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 pr-3">{row.status}</td>
                      <td className="py-2 pr-3">
                        {row.amount != null
                          ? `${row.amount} ${row.currency}`
                          : `— ${row.currency}`}
                      </td>
                      <td className="py-2 pr-3">{row.payment_type}</td>
                      <td>
                        {(row.status === "succeeded" || row.status === "recorded") && row.payment_type !== "usage_meter" && (
                          <Button variant="outline" size="sm" onClick={() => {
                            setCommitmentId(row.id);
                            document.getElementById("qty")?.focus();
                          }}>Select commitment</Button>
                        )}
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
            existing payment or subscription commitment. If you pass a meter
            event name and the commitment has a Stripe customer id, payment-service
            also posts a Stripe Billing meter event. This is not Stripe meter
            catalog setup.
          </p>
          <UsageForm
            commitmentId={commitmentId}
            setCommitmentId={setCommitmentId}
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

function UsageForm({
  commitmentId,
  setCommitmentId,
  onRecord,
  pending,
}: {
  commitmentId: string;
  setCommitmentId: (id: string) => void;
  onRecord: (body: {
    commitmentBillingRecordId: string;
    quantity: number;
    eventName?: string;
    identifier?: string;
  }) => Promise<unknown>;
  pending: boolean;
}) {
  const [quantity, setQuantity] = useState("1");
  const [eventName, setEventName] = useState("");

  return (
    <div className="space-y-3 max-w-md">
      <div>
        <Label htmlFor="commit">Commitment billing record id</Label>
        <Input
          id="commit"
          placeholder="uuid from a payment or subscription"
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
