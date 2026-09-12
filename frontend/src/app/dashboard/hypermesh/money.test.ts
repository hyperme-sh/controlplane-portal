import { describe, expect, it } from "vitest";

import {
  catalogHourCents,
  catalogPriceId,
  formatPer1kFromCents,
  formatPerHourFromCents,
  formatUsdFromCents,
} from "@/app/dashboard/hypermesh/money";

describe("hypermesh money", () => {
  it("formats API cents and never invents a price", () => {
    expect(formatUsdFromCents(1234)).toBe("$12.34");
    expect(formatPerHourFromCents(1234)).toBe("$12.34/hr");
    expect(formatPer1kFromCents(15)).toBe("$0.15/1k tokens");
    expect(formatUsdFromCents(null)).toBeNull();
    expect(formatPerHourFromCents(undefined)).toBeNull();
  });

  it("binds catalog hour and price id fields", () => {
    expect(catalogHourCents({ loaded_hour_min_cents: 567 })).toBe(567);
    expect(catalogHourCents({ hourly_rate_cents: 800 })).toBe(800);
    expect(catalogHourCents({})).toBeNull();
    expect(catalogPriceId({ price_id: "price_catalog_llama" })).toBe(
      "price_catalog_llama"
    );
    expect(catalogPriceId({ stripe_price_id: "price_alt" })).toBe("price_alt");
    expect(catalogPriceId({})).toBeUndefined();
  });
});
