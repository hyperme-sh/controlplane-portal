// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
const send = vi.hoisted(() => vi.fn(() => new Promise<boolean>(() => {})));
vi.mock("./crash-server", () => ({ sendCrash: send, serverCrashReport: () => ({ schema: "portal.crash.v1" }) }));
import { serviceFetch } from "./service-connectivity";
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
it("returns the upstream error while Azure reporting remains pending", async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  const response = new Response(null, { status: 503, headers: { "X-Service-Version": "1.2.3" } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  expect(await serviceFetch("user", "https://upstream.invalid")).toBe(response);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
});
