"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuthTransport } from "@/lib/auth-transport-context";
import {
  useAiInference,
  useAiUsageHistory,
  useAiUsageSummary,
  useCryptoBudgetsList,
} from "@/hooks/use-ai";
import type { components } from "@/lib/schema/panopticon-api";

type UsageRow = components["schemas"]["InferenceRecordResponse"];

export function AiPage() {
  const infer = useAiInference();
  const { mode } = useAuthTransport();
  const [model, setModel] = useState("gpt-4o-mini");
  const [prompt, setPrompt] = useState("Hello");
  const [billingMode, setBillingMode] = useState<"none" | "crypto" | "stripe">(
    "none"
  );
  const [budgetId, setBudgetId] = useState("");
  const [stripeCustomerId, setStripeCustomerId] = useState("");

  const summary = useAiUsageSummary();
  const budgets = useCryptoBudgetsList(20, 0);
  const history = useAiUsageHistory(50, 0, undefined, 20_000);

  const usageItems: UsageRow[] =
    history.data &&
    typeof history.data === "object" &&
    "items" in history.data
      ? (history.data as { items: UsageRow[] }).items
      : [];

  const columns = useMemo<ColumnDef<UsageRow>[]>(
    () => [
      {
        accessorKey: "created_at",
        header: "Time",
        cell: ({ getValue }) => {
          const v = getValue() as string;
          try {
            return new Date(v).toLocaleString();
          } catch {
            return v;
          }
        },
      },
      { accessorKey: "model", header: "Model" },
      {
        id: "tokens",
        header: "Tokens",
        cell: ({ row }) =>
          `${row.original.input_tokens} / ${row.original.output_tokens}`,
      },
      {
        accessorKey: "cost_usd",
        header: "USD",
      },
      { accessorKey: "billing_mode", header: "Billing" },
    ],
    []
  );

  const table = useReactTable({
    data: usageItems,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const agentLabel =
    mode === "api_key"
      ? "Agent (API key)"
      : mode === "client_credentials"
        ? "Agent (OAuth2 M2M)"
        : "User (OIDC)";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">AI usage</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Metered inference (ai-service). Auth mode: {agentLabel}. Usage table
          refetches every 20s.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fiat-style summary (DB)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {summary.isLoading ? (
              <p className="text-muted-foreground">Loading…</p>
            ) : (
              <>
                <p>
                  Total cost (USD):{" "}
                  <span className="font-medium tabular-nums">
                    {summary.data?.total_cost_usd ?? "—"}
                  </span>
                </p>
                <p>
                  Input tokens:{" "}
                  {summary.data?.total_input_tokens?.toString() ?? "—"}
                </p>
                <p>
                  Output tokens:{" "}
                  {summary.data?.total_output_tokens?.toString() ?? "—"}
                </p>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Crypto budgets</CardTitle>
          </CardHeader>
          <CardContent>
            {budgets.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {(budgets.data?.items ?? []).map((b) => (
                  <li
                    key={b.id}
                    className="rounded-md border p-2 flex justify-between gap-2"
                  >
                    <span className="truncate">{b.label ?? b.id}</span>
                    <span className="tabular-nums text-muted-foreground shrink-0">
                      {b.allocated_lamports} / {b.ceiling_lamports} lamports
                    </span>
                  </li>
                ))}
                {(budgets.data?.items?.length ?? 0) === 0 && (
                  <p className="text-muted-foreground">No budgets.</p>
                )}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Inference</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="model">Model</Label>
            <Input
              id="model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="prompt">User message</Label>
            <Input
              id="prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>
          <div>
            <Label>Billing mode</Label>
            <Select
              value={billingMode}
              onValueChange={(v) =>
                setBillingMode(v as "none" | "crypto" | "stripe")
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">none</SelectItem>
                <SelectItem value="stripe">stripe (meter)</SelectItem>
                <SelectItem value="crypto">crypto (budget)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {billingMode === "crypto" ? (
            <div>
              <Label htmlFor="bid">Budget ID</Label>
              <Input
                id="bid"
                value={budgetId}
                onChange={(e) => setBudgetId(e.target.value)}
                placeholder="uuid"
              />
            </div>
          ) : null}
          {billingMode === "stripe" ? (
            <div>
              <Label htmlFor="cus">Stripe customer id (optional)</Label>
              <Input
                id="cus"
                value={stripeCustomerId}
                onChange={(e) => setStripeCustomerId(e.target.value)}
                placeholder="cus_..."
              />
            </div>
          ) : null}
          <Button
            type="button"
            disabled={infer.isPending}
            onClick={() => {
              const body: components["schemas"]["InferenceRequest"] = {
                model,
                prompt,
                billing_mode: billingMode,
              };
              if (billingMode === "crypto" && budgetId.trim()) {
                body.budget_id = budgetId.trim();
              }
              if (billingMode === "stripe" && stripeCustomerId.trim()) {
                body.stripe_customer_id = stripeCustomerId.trim();
              }
              void infer.mutateAsync(body);
            }}
          >
            Run
          </Button>
          {infer.data && (
            <pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 text-xs">
              {JSON.stringify(infer.data, null, 2)}
            </pre>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Token usage history</CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void history.refetch()}
          >
            Refresh now
          </Button>
        </CardHeader>
        <CardContent>
          {history.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id} className="border-b text-left">
                      {hg.headers.map((h) => (
                        <th key={h.id} className="p-2 font-medium">
                          {h.isPlaceholder
                            ? null
                            : flexRender(
                                h.column.columnDef.header,
                                h.getContext()
                              )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="border-b">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="p-2">
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {usageItems.length === 0 && (
                <p className="text-sm text-muted-foreground py-4">
                  No rows yet.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
