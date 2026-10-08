"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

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
import {
  useCreateListing,
  useMarketplaceListings,
  usePurchaseListing,
} from "@/hooks/use-marketplace";
import {
  useOpenUsdcListingPayment,
  useSettleUsdcTestCredit,
} from "@/hooks/use-payments";
import type { components } from "@/lib/schema/panopticon-api";

type ListingRow = components["schemas"]["ListingResponse"];

const listingFormSchema = z.object({
  title: z.string().min(1, "Required"),
  description: z.string().optional(),
  listing_type: z.enum(["plugin", "agent", "config", "hardware"]),
  price_type: z.enum(["free", "one_time", "subscription", "usage"]),
  price_amount: z.number().int().min(0).optional(),
  stripe_price_id: z.string().optional(),
  is_public: z.boolean(),
});

type ListingFormValues = z.infer<typeof listingFormSchema>;

export function MarketplacePage() {
  const [section, setSection] = useState<"browse" | "mine">("browse");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [licenseKey, setLicenseKey] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [paidBillingInput, setPaidBillingInput] = useState("");

  const mine = section === "mine";
  const listingType = typeFilter === "all" ? undefined : typeFilter;

  const { data, isLoading } = useMarketplaceListings(
    false,
    listingType,
    mine,
    50,
    0
  );
  const createListing = useCreateListing();
  const purchase = usePurchaseListing();
  const openUsdc = useOpenUsdcListingPayment();
  const settleUsdc = useSettleUsdcTestCredit();
  const [usdcNotice, setUsdcNotice] = useState<string | null>(null);

  const payListingInUsdc = useCallback(async (listing: ListingRow) => {
    if (listing.price_amount == null || listing.price_amount <= 0) return;
    setUsdcNotice(null);
    const payment = await openUsdc.mutateAsync({
      listingId: listing.id,
      amountCents: listing.price_amount,
    });
    if (!payment.test_credit_available) {
      setPaidBillingInput(payment.billing_record_id);
      setUsdcNotice(
        `USDC payment ${payment.billing_record_id} is open. USDC deposit is not open yet; complete the purchase once it has succeeded.`
      );
      return;
    }
    const settled = await settleUsdc.mutateAsync(payment.billing_record_id);
    if (settled.status !== "succeeded") {
      setUsdcNotice(`USDC payment ${settled.billing_record_id} is ${settled.status}.`);
      return;
    }
    const res = await purchase.mutateAsync({
      listingId: listing.id,
      billingRecordId: settled.billing_record_id,
    });
    if (res?.license_key) {
      setLicenseKey(res.license_key);
      setLicenseOpen(true);
    }
  }, [openUsdc, settleUsdc, purchase]);

  const items: ListingRow[] =
    data && typeof data === "object" && "items" in data
      ? (data as { items: ListingRow[] }).items
      : [];

  const form = useForm<ListingFormValues>({
    resolver: zodResolver(listingFormSchema),
    defaultValues: {
      title: "",
      description: "",
      listing_type: "plugin",
      price_type: "free",
      price_amount: undefined,
      stripe_price_id: "",
      is_public: false,
    },
  });

  const priceType = form.watch("price_type");

  const columns = useMemo<ColumnDef<ListingRow>[]>(
    () => [
      { accessorKey: "title", header: "Title" },
      { accessorKey: "listing_type", header: "Type" },
      {
        id: "price",
        header: "Price",
        cell: ({ row }) => {
          const r = row.original;
          const amt =
            r.price_amount != null ? String(r.price_amount) : "—";
          return (
            <span className="text-sm">
              {r.price_type} {r.price_type !== "free" ? `· ${amt}` : ""}
            </span>
          );
        },
      },
      {
        id: "public",
        header: "Public",
        cell: ({ row }) => (row.original.is_public ? "Yes" : "No"),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex flex-wrap gap-2 justify-end">
              {r.price_type === "free" ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={purchase.isPending}
                  onClick={() =>
                    purchase.mutateAsync({ listingId: r.id }).then((res) => {
                      if (res?.license_key) {
                        setLicenseKey(res.license_key);
                        setLicenseOpen(true);
                      }
                    })
                  }
                >
                  Purchase
                </Button>
              ) : (
                <>
                  {r.price_type !== "subscription" &&
                  r.price_amount != null &&
                  r.price_amount > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        openUsdc.isPending || settleUsdc.isPending || purchase.isPending
                      }
                      onClick={() => {
                        void payListingInUsdc(r).catch(() => undefined);
                      }}
                    >
                      Pay in USDC
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    disabled={purchase.isPending}
                    onClick={() => {
                      const bid = paidBillingInput.trim();
                      if (!bid) return;
                      void purchase.mutateAsync({
                        listingId: r.id,
                        billingRecordId: bid,
                      }).then((res) => {
                        if (res?.license_key) {
                          setLicenseKey(res.license_key);
                          setLicenseOpen(true);
                        }
                      });
                    }}
                  >
                    Complete with billing ID
                  </Button>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [purchase, paidBillingInput, openUsdc, settleUsdc, payListingInUsdc]
  );

  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Marketplace</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse listings, create as a seller, and purchase. Paid listings
            are paid in USDC; there is no card checkout. Pay in USDC opens a
            payment bound to the listing, or complete with an existing billing
            record id. Subscription and usage listings use the same billing-record
            purchase path as one-time. After a usage purchase, metered usage is
            recorded on payment-service (internal billing row; optional Stripe
            meter event).
          </p>
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          New listing
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 border-b pb-2">
        <Button
          type="button"
          variant={section === "browse" ? "default" : "ghost"}
          size="sm"
          onClick={() => setSection("browse")}
        >
          Browse
        </Button>
        <Button
          type="button"
          variant={section === "mine" ? "default" : "ghost"}
          size="sm"
          onClick={() => setSection("mine")}
        >
          My listings
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="mkt-type" className="text-sm">
          Type
        </Label>
        <Select
          value={typeFilter}
          onValueChange={(v) => {
            if (v != null) setTypeFilter(v);
          }}
        >
          <SelectTrigger id="mkt-type" className="w-[200px]">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="plugin">Plugin</SelectItem>
            <SelectItem value="agent">Agent</SelectItem>
            <SelectItem value="config">Config</SelectItem>
            <SelectItem value="hardware">Hardware</SelectItem>
          </SelectContent>
        </Select>
        {section === "browse" ? (
          <Input
            className="max-w-sm"
            placeholder="Optional: paste a billing record UUID (manual complete)"
            value={paidBillingInput}
            onChange={(e) => setPaidBillingInput(e.target.value)}
          />
        ) : null}
        {usdcNotice ? (
          <p className="text-sm text-muted-foreground" role="status">
            {usdcNotice}
          </p>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Listings</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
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
                        <td key={cell.id} className="p-2 align-top">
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
              {items.length === 0 && (
                <p className="text-sm text-muted-foreground py-4">No listings.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {licenseOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="max-w-md w-full">
            <CardHeader>
              <CardTitle className="text-base">Purchase complete</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">License key:</p>
              <pre className="rounded-md border bg-muted/40 p-3 text-xs break-all">
                {licenseKey}
              </pre>
              <div className="flex gap-2 justify-end">
                <Button type="button" variant="outline" onClick={() => setLicenseOpen(false)}>
                  Close
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(licenseKey ?? "");
                  }}
                >
                  Copy
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <CardTitle className="text-base">Create listing</CardTitle>
            </CardHeader>
            <CardContent>
          <form
            className="space-y-3"
            onSubmit={form.handleSubmit((vals) => {
              const meta: Record<string, unknown> = {};
              if (vals.stripe_price_id?.trim()) {
                meta.stripe_price_id = vals.stripe_price_id.trim();
              }
              void createListing
                .mutateAsync({
                  title: vals.title,
                  description: vals.description ?? "",
                  listing_type: vals.listing_type,
                  price_type: vals.price_type,
                  price_amount:
                    vals.price_type === "free"
                      ? null
                      : (vals.price_amount ?? null),
                  metadata: meta,
                  is_public: vals.is_public,
                })
                .then(() => {
                  setCreateOpen(false);
                  form.reset();
                });
            })}
          >
            <div>
              <Label htmlFor="title">Title</Label>
              <Input id="title" {...form.register("title")} />
              {form.formState.errors.title ? (
                <p className="text-xs text-destructive mt-1">
                  {form.formState.errors.title.message}
                </p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="desc">Description</Label>
              <Input id="desc" {...form.register("description")} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Type</Label>
                <Select
                  value={form.watch("listing_type")}
                  onValueChange={(v) =>
                    form.setValue(
                      "listing_type",
                      v as ListingFormValues["listing_type"]
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="plugin">plugin</SelectItem>
                    <SelectItem value="agent">agent</SelectItem>
                    <SelectItem value="config">config</SelectItem>
                    <SelectItem value="hardware">hardware</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Price type</Label>
                <Select
                  value={form.watch("price_type")}
                  onValueChange={(v) =>
                    form.setValue(
                      "price_type",
                      v as ListingFormValues["price_type"]
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="free">free</SelectItem>
                    <SelectItem value="one_time">one_time</SelectItem>
                    <SelectItem value="subscription">subscription</SelectItem>
                    <SelectItem value="usage">usage</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {priceType !== "free" ? (
              <div>
                <Label htmlFor="amt">Price (cents)</Label>
                <Input
                  id="amt"
                  type="number"
                  {...form.register("price_amount", {
                    valueAsNumber: true,
                    setValueAs: (v) =>
                      v === "" || v === null || Number.isNaN(Number(v))
                        ? undefined
                        : Number(v),
                  })}
                />
              </div>
            ) : null}
            {priceType !== "free" ? (
              <div>
                <Label htmlFor="spid">Stripe price id (metadata)</Label>
                <Input
                  id="spid"
                  placeholder="price_..."
                  {...form.register("stripe_price_id")}
                />
                {priceType === "usage" ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    After purchase, record usage against the commitment billing
                    record (internal row; optional Stripe meter event).
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="pub"
                {...form.register("is_public")}
              />
              <Label htmlFor="pub">Public</Label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createListing.isPending}>
                Create
              </Button>
            </div>
          </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
