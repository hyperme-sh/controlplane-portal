/** In-process Auth.js endpoint contract; no server, browser or external calls. */
import { webcrypto } from "node:crypto";
import { Auth } from "@auth/core";
import { afterEach, expect, it, vi } from "vitest";
import { endPortalSession } from "./portal-signout";

afterEach(() => vi.unstubAllGlobals());
it.each([false, true])("native endpoint enforces CSRF and clears the session cookie only on accepted logout (missing CSRF=%s)", async missingCsrf => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("BroadcastChannel", undefined);
  const cookies = new Map<string, string>([["authjs.session-token", "synthetic-session"]]);
  let deleted = false;
  const paths: string[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    paths.push(input);
    const headers = new Headers(init.headers);
    headers.set("cookie", [...cookies].filter(([name]) => !(missingCsrf && name.includes("csrf-token")))
      .map(([name, value]) => `${name}=${value}`).join("; "));
    const response = await Auth(new Request(new URL(input, window.location.origin), { ...init, headers }), {
      basePath: "/api/auth", trustHost: true, secret: "synthetic-contract-secret-only", providers: [],
      session: { strategy: "jwt" }, jwt: { decode: async () => ({ sub: "synthetic" }) },
      logger: { error: () => {}, warn: () => {}, debug: () => {} },
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const equals = pair.indexOf("=");
      const name = pair.slice(0, equals), value = pair.slice(equals + 1);
      cookies.set(name, value);
      if (name === "authjs.session-token" && /Max-Age=0/i.test(cookie)) deleted = true;
    }
    return response;
  });
  if (missingCsrf) await expect(endPortalSession()).rejects.toThrow("could not complete");
  else await expect(endPortalSession()).resolves.toBeUndefined();
  expect(deleted).toBe(!missingCsrf);
  expect(paths).toEqual(["/api/auth/csrf", "/api/auth/signout"]);
});
