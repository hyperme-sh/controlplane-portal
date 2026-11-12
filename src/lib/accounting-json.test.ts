import { expect, it } from "vitest";
import { parseAccountingJson } from "./accounting-json";
import { quantitySchema } from "./accounting-contract";

it("preserves the maximum signed 64-bit quota through JSON decoding", () => {
  const raw = parseAccountingJson('{"amount":9223372036854775807,"unit":"tokens"}');
  expect(quantitySchema.parse(raw).amount).toBe("9223372036854775807");
});

it.each(["9223372036854775808", "-1", "1.5", "1e3"])("refuses noncanonical or out-of-range wire amounts: %s", amount => {
  expect(quantitySchema.safeParse(parseAccountingJson(`{"amount":${amount},"unit":"tokens"}`)).success).toBe(false);
});

it.each(["garbage", "", "01", "-1", "1.5", "9223372036854775808"])("refuses malformed string amounts without throwing: %s", amount => {
  expect(quantitySchema.safeParse({amount, unit:"tokens"}).success).toBe(false);
});
