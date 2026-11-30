// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { NextRequest, type NextFetchEvent } from "next/server";
import middleware from "./middleware";

const secret = "unit-test-session-secret-with-at-least-32-characters";
const cookieName = "__Secure-authjs.session-token";
const dashboard = "https://portal.example/dashboard";
const event = {} as NextFetchEvent;

afterEach(() => vi.unstubAllEnvs());

it("verifies a normal signed-in dashboard request without forwarding or rotating its cookie", async () => {
  vi.stubEnv("AUTH_SECRET", secret);
  const cookie = await encode({ secret, salt: cookieName, token: { sub: "ordinary-user" } });
  const request = new NextRequest(dashboard, { headers: { Cookie: cookieName + "=" + cookie } });
  const response = await middleware(request, event);

  expect(response?.headers.get("x-middleware-next")).toBe("1");
  expect(response?.headers.getSetCookie()).toEqual([]);
});

it("redirects an unsigned dashboard request to login", async () => {
  vi.stubEnv("AUTH_SECRET", secret);
  const response = await middleware(new NextRequest(dashboard), event);
  expect(new URL(response!.headers.get("location")!).pathname).toBe("/login");
});

it("ships no runtime reads of the removed admission setting", () => {
  const sources = readdirSync("src", { recursive: true, encoding: "utf8" });
  const setting = ["PORTAL", "NIGHTLY", "RUN", "CONFIG"].join("_");
  for (const path of sources.filter(path => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))) {
    expect(readFileSync(join("src", path), "utf8"), path).not.toContain(setting);
  }
});
