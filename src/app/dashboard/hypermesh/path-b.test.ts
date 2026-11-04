import { describe, expect, it } from "vitest";

import {
  measuredFieldLabel,
  NOT_SOAKED_COPY,
  optionalStamp,
} from "@/app/dashboard/hypermesh/path-b";

describe("AGX bench measured-field labels", () => {
  it("renders null measurements as not soaked and never as 0", () => {
    expect(measuredFieldLabel(null)).toBe(NOT_SOAKED_COPY);
    expect(measuredFieldLabel(undefined)).toBe(NOT_SOAKED_COPY);
    expect(measuredFieldLabel(null)).not.toBe("0");
    expect(measuredFieldLabel(12.5)).toBe("12.5");
    expect(measuredFieldLabel(0)).toBe("0");
  });

  it("leaves non-measured stamps blank instead of inventing a time", () => {
    expect(optionalStamp(null)).toBe("—");
    expect(optionalStamp("2020-01-02T00:00:00Z")).toBe("2020-01-02T00:00:00Z");
  });
});
