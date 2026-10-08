import { describe, expect, it } from "vitest";

import {
  catalogHourCents,
  formatPer1kFromCents,
  formatPerHourFromCents,
  formatUsdFromCents,
  formatUsdcFromAtoms,
} from "@/app/dashboard/hypermesh/money";
import {
  payoutAllocation,
  payoutForLease,
} from "@/app/dashboard/hypermesh/settlement";

describe("hypermesh money", () => {
  it("formats API cents and never invents a price", () => {
    expect(formatUsdFromCents(1234)).toBe("$12.34");
    expect(formatPerHourFromCents(1234)).toBe("$12.34/hr");
    expect(formatPer1kFromCents(15)).toBe("$0.15/1k tokens");
    expect(formatUsdFromCents(null)).toBeNull();
    expect(formatPerHourFromCents(undefined)).toBeNull();
  });

  it("binds catalog hour fields", () => {
    expect(catalogHourCents({ loaded_hour_min_cents: 567 })).toBe(567);
    expect(catalogHourCents({ hourly_rate_cents: 800 })).toBe(800);
    expect(catalogHourCents({})).toBeNull();
  });

  it("formats USDC atoms with 6 decimals", () => {
    expect(formatUsdcFromAtoms(12_000_000)).toBe("12.00 USDC");
    expect(formatUsdcFromAtoms(12_340_000)).toBe("12.34 USDC");
    expect(formatUsdcFromAtoms(null)).toBeNull();
  });

  it("leaves USDC allocation off unless payout net fields are present", () => {
    expect(payoutAllocation(undefined)).toBeNull();
    expect(
      payoutAllocation({
        lease_id: "lease-1",
        kind: "p2_loaded_model",
        gross_cents: 1200,
        net_cents: 1056,
        net_usdc_atoms: 10_560_000,
        status: "pending",
      })
    ).toEqual({
      net_cents: 1056,
      net_usdc_atoms: 10_560_000,
      status: "pending",
    });
    expect(
      payoutForLease(
        [
          {
            lease_id: "other",
            kind: "p2_loaded_model",
            gross_cents: 100,
            net_cents: 88,
          },
        ],
        "lease-1"
      )
    ).toBeUndefined();
  });
});
