import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import { enrollmentAuthUrl } from "@/lib/enrollment-auth";
import { getMarketplaceTenantId } from "@/lib/hypermesh-marketplace";

const url = enrollmentAuthUrl("/enrollment/marketplace");
describe("marketplace discovery", () => {
  it("uses the deployed UUID", async () => {
    const tenant = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    server.use(http.get(url, () => HttpResponse.json({ tenant_id: tenant })));
    await expect(getMarketplaceTenantId()).resolves.toBe(tenant);
  });
  it("fails when discovery is unavailable", async () => {
    server.use(http.get(url, () => new HttpResponse(null, { status: 503 })));
    await expect(getMarketplaceTenantId()).rejects.toThrow("unavailable");
  });
  it("rejects an invalid deployment value", async () => {
    server.use(http.get(url, () => HttpResponse.json({ tenant_id: "invalid" })));
    await expect(getMarketplaceTenantId()).rejects.toThrow("invalid");
  });
});
