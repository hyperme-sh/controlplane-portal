import { afterEach, expect, it, vi } from "vitest";
import { serviceFetch } from "./service-connectivity";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("records the first response, a connection failure, and recovery without logging the URL", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  const response = new Response(null, { status: 403 });
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetch);
  const url = "https://api.example/leases/private?token=private";
  await serviceFetch("payment", url);
  await serviceFetch("payment", url);
  fetch.mockRejectedValueOnce(new TypeError("network"));
  await expect(serviceFetch("payment", url)).rejects.toThrow("network");
  await serviceFetch("payment", url);
  expect(log.mock.calls.map(call => call[1])).toEqual([
    { service: "payment", outcome: "responded", status: 403 },
    { service: "payment", outcome: "no-response" },
    { service: "payment", outcome: "responded", status: 403 },
  ]);
});
