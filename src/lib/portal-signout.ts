/** End the local Auth.js session without waiting for another session refresh. */
export async function endPortalSession() {
  const signal = AbortSignal.timeout(10_000);
  const csrf = await fetch("/api/auth/csrf", {
    credentials: "same-origin", cache: "no-store", redirect: "error", signal,
  });
  if (!csrf.ok) throw new Error("Local sign-out could not start.");
  const { csrfToken } = await csrf.json();
  if (typeof csrfToken !== "string" || !csrfToken) throw new Error("Local sign-out could not start.");
  // Use Auth.js's normal CSRF-protected endpoint. Its React redirect:false
  // helper additionally awaits _getSession after deleting the cookie, which
  // can strand logout when that unrelated refresh cannot finish.
  const callbackUrl = new URL("/signout/keycloak", window.location.origin).href;
  const response = await fetch("/api/auth/signout", {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
    body: new URLSearchParams({ csrfToken, callbackUrl }),
  });
  if (!response.ok) throw new Error("Local sign-out could not complete.");
  const result = await response.json();
  // Auth.js can return an error-page URL with HTTP 200. Never count that as
  // cookie removal or navigate to a response-supplied location.
  if (result?.url !== callbackUrl) throw new Error("Local sign-out could not complete.");
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel("next-auth");
      try { channel.postMessage({ event: "session", data: { trigger: "signout" } }); }
      finally { channel.close(); }
    } catch {
      // Other tabs can refresh independently; confirmed local logout must not
      // be stranded by a browser policy that disables cross-tab messaging.
    }
  }
}
