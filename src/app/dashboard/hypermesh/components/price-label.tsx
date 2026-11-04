import {
  formatPer1kFromCents,
  formatPerHourFromCents,
  formatUsdFromCents,
} from "@/app/dashboard/hypermesh/money";

type PriceUnit = "hour" | "1k" | "total";

export function PriceLabel({
  cents,
  unit,
  empty = "Price pending",
}: {
  cents: number | null | undefined;
  unit: PriceUnit;
  empty?: string;
}) {
  const text =
    unit === "hour"
      ? formatPerHourFromCents(cents)
      : unit === "1k"
        ? formatPer1kFromCents(cents)
        : formatUsdFromCents(cents);
  if (!text) {
    return <span className="hm-muted">{empty}</span>;
  }
  return <span className="hm-mono">{text}</span>;
}
