import { afterEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const signIn = vi.fn();
vi.mock("@/auth", () => ({ auth: () => auth(), signIn: (...args: unknown[]) => signIn(...args) }));

import { GET as login } from "@/app/login/route";
import { GET as signup } from "@/app/signup/route";
import { safeCallbackUrl } from "./auth-guard";

const origin = "https://portal.test.hyperme.sh";
const attacks = [
  ["tab", "/\t/attacker.example"],
  ["newline", "/\n/attacker.example"],
  ["carriage return", "/\r/attacker.example"],
  ["NUL", "/\0/attacker.example"],
  ["DEL", "/\u007f/attacker.example"],
  ["encoded tab", "/%09/attacker.example"],
  ["encoded newline", "/%0a/attacker.example"],
  ["encoded carriage return", "/%0d/attacker.example"],
  ["encoded NUL", "/%00/attacker.example"],
  ["encoded DEL", "/%7f/attacker.example"],
  ["scheme relative", "//attacker.example"],
  ["backslash", "/\\attacker.example"],
  ["encoded slash", "/%2fattack.example"],
  ["encoded backslash", "/%5c%5cattacker.example"],
  ["normalized authority", "/a/..//attacker.example"],
  ["encoded dot segment", "/%2e%2e//attacker.example"],
  ["absolute", "https://attacker.example"],
  ["malformed encoding", "/%E0%A4%A"],
] as const;
const paths = [
  "/dashboard/hypermesh/enroll?as=host&next=%2Fdashboard%2Fhypermesh%2Fhost",
  "/dashboard/search?q=a%26b&return=https%3A%2F%2Fdocs.example%2Fx",
  "/dashboard?text=a%09b",
  "/dashboard#section",
  "/dashboard/models/100%25",
] as const;

afterEach(() => { auth.mockReset(); signIn.mockReset(); });

it.each(attacks)("rejects %s and checks the final resolved helper URL", (_name, raw) => {
  const safe = safeCallbackUrl(raw);
  expect(safe).toBe("/dashboard");
  expect(new URL(safe, origin).href).toBe(`${origin}/dashboard`);
});
it.each(paths)("preserves same-origin path/query data %s", raw => {
  const safe = safeCallbackUrl(raw);
  expect(safe).toBe(raw);
  expect(new URL(safe, origin).origin).toBe(origin);
});
it("returns canonical dot-segment paths without changing the origin", () => {
  expect(safeCallbackUrl("/account/../dashboard?x=%2F")).toBe("/dashboard?x=%2F");
});

describe.each([
  ["login", login, "/login"],
  ["signup", signup, "/signup?provider=google"],
] as const)("%s final redirects", (_name, handler, route) => {
  function request(raw: string) {
    const url = new URL(route, origin);
    url.searchParams.set("callbackUrl", raw);
    return new Request(url);
  }
  it.each(attacks)("keeps authenticated and provider %s callbacks on-site", async (_case, raw) => {
    auth.mockResolvedValue({ accessToken: "test-access-token" });
    const response = await handler(request(raw));
    expect(response?.headers.get("location")).toBe(`${origin}/dashboard`);
    expect(signIn).not.toHaveBeenCalled();

    auth.mockResolvedValue(null);
    await handler(request(raw));
    const options = signIn.mock.calls[0][1] as { redirectTo: string };
    expect(options.redirectTo).toBe("/dashboard");
    expect(new URL(options.redirectTo, origin).href).toBe(`${origin}/dashboard`);
    if (route.startsWith("/signup")) expect(signIn.mock.calls[0][2]).toEqual({ kc_idp_hint: "google" });
  });
  it.each(paths)("retains valid callback %s through both handoffs", async raw => {
    auth.mockResolvedValue({ accessToken: "test-access-token" });
    const response = await handler(request(raw));
    expect(response?.headers.get("location")).toBe(new URL(raw, origin).href);
    auth.mockResolvedValue(null);
    await handler(request(raw));
    const options = signIn.mock.calls[0][1] as { redirectTo: string };
    expect(options.redirectTo).toBe(raw);
    expect(new URL(options.redirectTo, origin).origin).toBe(origin);
  });
});
