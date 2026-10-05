import { afterEach, expect, it, vi } from "vitest";
import { hypermeshFetch } from "./portal-fetch";
afterEach(() => vi.unstubAllGlobals());
it.each([401,403,503])("only requests login recovery for authentication rejection: %s", async status => {
  const recover = vi.fn();
  window.addEventListener("portal:reauthenticate", recover);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({detail:"unavailable"}), {status})));
  try {
    await expect(hypermeshFetch("/test")).rejects.toThrow("unavailable");
    expect(recover).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  } finally { window.removeEventListener("portal:reauthenticate", recover); }
});
