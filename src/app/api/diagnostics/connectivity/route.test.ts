import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { session } = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/auth", () => ({ auth: session }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

function post(event: object, origin = "https://portal.example") {
  vi.stubEnv("AUTH_URL", "https://portal.example");
  return POST(new Request("https://portal.example/api/diagnostics/connectivity", {
    method: "POST", headers: { origin }, body: JSON.stringify(event),
  }));
}

it("logs a responding service and HTTP status without client-supplied context", async () => {
  session.mockResolvedValue({ user: {} });
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  expect((await post({ service: "payment", outcome: "responded", status: 403, path: "private" })).status).toBe(204);
  expect(JSON.parse(log.mock.calls[0][0])).toEqual({
    event: "portal.service-connectivity", source: "browser", service: "payment", outcome: "responded", status: 403,
  });
});

it("rejects cross-origin, signed-out and invalid events", async () => {
  expect((await post({}, "https://another.example")).status).toBe(403);
  session.mockResolvedValue(null);
  expect((await post({})).status).toBe(401);
  session.mockResolvedValue({ user: {} });
  expect((await post({ service: "unknown", outcome: "no-response" })).status).toBe(400);
});
