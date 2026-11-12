import { afterEach, expect, it, vi } from "vitest";
import { crashReport } from "@/lib/crash-contract";
const send = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock("@/lib/crash-server", () => ({ sendCrash: send }));
import { POST } from "./route";
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
const event = crashReport("browser", "render-error", { version: "1.2.3" });
function request(body: string, origin = "https://portal.example") {
  return new Request("https://portal.example/api/diagnostics/crashes", { method: "POST", body,
    headers: { origin, "content-type": "application/json" } });
}
it("accepts anonymous same-origin reports without passing request data", async () => {
  vi.stubEnv("AUTH_URL", "https://portal.example");
  expect((await POST(request(JSON.stringify(event)))).status).toBe(204);
  expect(send).toHaveBeenCalledWith(event);
  expect(send.mock.calls[0]).toHaveLength(1);
});
it("refuses foreign origins, oversized streams and extra personal fields", async () => {
  vi.stubEnv("AUTH_URL", "https://portal.example");
  expect((await POST(request(JSON.stringify(event), "https://evil.example"))).status).toBe(403);
  expect((await POST(request("x".repeat(2049)))).status).toBe(413);
  expect((await POST(request(JSON.stringify({ ...event, email: "private@example.com" })))).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});
it("does not claim delivery when ingestion is unavailable", async () => {
  vi.stubEnv("AUTH_URL", "https://portal.example");
  send.mockResolvedValueOnce(false);
  expect((await POST(request(JSON.stringify(event)))).status).toBe(503);
});
