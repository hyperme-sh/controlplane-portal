import { afterEach, expect, it, vi } from "vitest";
import { endPortalSession } from "./portal-signout";

const callbackUrl = () => new URL("/signout/keycloak", window.location.origin).href;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("uses the normal CSRF-protected logout and never waits for a session refresh", async () => {
  const postMessage = vi.fn(), close = vi.fn();
  vi.stubGlobal("BroadcastChannel", class { constructor(public name: string) { expect(name).toBe("next-auth"); } postMessage = postMessage; close = close; });
  const fetcher = vi.fn()
    .mockResolvedValueOnce(json({ csrfToken: "csrf-only" }))
    .mockResolvedValueOnce(json({ url: callbackUrl() }));
  vi.stubGlobal("fetch", fetcher);
  await endPortalSession();
  expect(fetcher).toHaveBeenCalledTimes(2);
  const [csrfUrl, csrfOptions] = fetcher.mock.calls[0];
  expect(csrfUrl).toBe("/api/auth/csrf");
  expect(csrfOptions).toMatchObject({ credentials: "same-origin", cache: "no-store", redirect: "error" });
  const [url, options] = fetcher.mock.calls[1];
  expect(url).toBe("/api/auth/signout");
  expect(options).toMatchObject({ method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" } });
  expect(options.signal).toBe(csrfOptions.signal);
  expect(options.body.get("csrfToken")).toBe("csrf-only");
  expect(options.body.get("callbackUrl")).toBe(callbackUrl());
  expect(postMessage).toHaveBeenCalledWith({ event: "session", data: { trigger: "signout" } });
  expect(close).toHaveBeenCalledOnce();
});

it.each([json({}, 403), json({}), json({ csrfToken: "" }), json({ csrfToken: 1 })])("refuses invalid CSRF without posting logout", async response => {
  const fetcher = vi.fn().mockResolvedValue(response); vi.stubGlobal("fetch", fetcher);
  await expect(endPortalSession()).rejects.toThrow("could not start");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([
  () => json({ url: callbackUrl() }, 403),
  () => json({ url: callbackUrl() }, 500),
  () => json({ url: new URL("/api/auth/error?error=MissingCSRF", window.location.origin).href }),
  () => json({ url: "https://untrusted.example/signout/keycloak" }),
  () => json({}),
])("does not report success for an HTTP or Auth.js error redirect", async response => {
  const broadcast = vi.fn(); vi.stubGlobal("BroadcastChannel", broadcast);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ csrfToken: "csrf" })).mockResolvedValueOnce(response()));
  await expect(endPortalSession()).rejects.toThrow("could not complete");
  expect(broadcast).not.toHaveBeenCalled();
});

it("shares a bounded cancellation signal through body consumption", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  let readBody!: () => void;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ csrfToken: "csrf" })).mockResolvedValueOnce({
    ok: true, json: () => new Promise((_resolve, reject) => {
      readBody = () => controller.abort();
      controller.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }),
  }));
  const result = endPortalSession();
  const failed = expect(result).rejects.toMatchObject({ name: "AbortError" });
  await vi.waitFor(() => expect(readBody).toBeTypeOf("function"));
  readBody();
  await failed;
  expect(timeout).toHaveBeenCalledWith(10_000);
});

it("does not strand confirmed logout when cross-tab messaging is unavailable", async () => {
  vi.stubGlobal("BroadcastChannel", class { constructor() { throw new Error("disabled"); } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ csrfToken: "csrf" })).mockResolvedValueOnce(json({ url: callbackUrl() })));
  await expect(endPortalSession()).resolves.toBeUndefined();
});

it.each([() => Promise.reject(new TypeError("offline")), () => Promise.resolve(new Response("not-json"))])("refuses transport and malformed logout responses", async response => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ csrfToken: "csrf" })).mockImplementationOnce(response));
  await expect(endPortalSession()).rejects.toBeDefined();
});
