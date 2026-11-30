// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import type { NextAuthRequest } from "next-auth";
import middleware from "./middleware";

const authenticate = vi.hoisted(() => vi.fn());
vi.mock("next-auth", () => ({
  default: () => ({
    auth: (guard: (req: NextAuthRequest) => Response) => (req: NextAuthRequest) => {
      req.auth = authenticate(req);
      const response = guard(req);
      response.headers.append("Set-Cookie", "__Secure-authjs.session-token=old; Secure; Path=/");
      return response;
    },
  }),
}));

const dashboard = "https://portal.example/dashboard";
const event = {} as NextFetchEvent;

beforeEach(() => authenticate.mockReset());

it("uses the ordinary session check for a signed-in dashboard request", async () => {
  authenticate.mockReturnValue({ user: { name: "Ordinary user" } });
  const request = new NextRequest(dashboard);
  const response = await middleware(request, event);

  expect(authenticate).toHaveBeenCalledExactlyOnceWith(request);
  expect(response?.headers.get("x-middleware-next")).toBe("1");
  expect(response?.headers.getSetCookie()).toEqual([]);
});

it("redirects an unsigned dashboard request to login", async () => {
  authenticate.mockReturnValue(null);
  const response = await middleware(new NextRequest(dashboard), event);
  expect(response?.headers.get("location")).toBe("https://portal.example/login?callbackUrl=%2Fdashboard");
});

it("ships no runtime reads of the removed admission setting", () => {
  const sources = readdirSync("src", { recursive: true, encoding: "utf8" });
  const setting = ["PORTAL", "NIGHTLY", "RUN", "CONFIG"].join("_");
  for (const path of sources.filter(path => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))) {
    expect(readFileSync(join("src", path), "utf8"), path).not.toContain(setting);
  }
});
