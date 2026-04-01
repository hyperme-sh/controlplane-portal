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

export function PaymentsPage() {
  const [budgetId, setBudgetId] = useState("");
  const { data: budget, isLoading } = useCryptoBudget(
    budgetId.trim() || null
  );
  const create = useCreateCryptoBudget();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Payments &amp; budgets</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Crypto budgets on payment-service (Stripe flows remain on gateway).
        </p>
      </div>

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
        <CardContent>
          <CreateBudgetForm
            onCreate={(body) => create.mutateAsync(body)}
            pending={create.isPending}
          />
        </CardContent>
      </Card>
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
