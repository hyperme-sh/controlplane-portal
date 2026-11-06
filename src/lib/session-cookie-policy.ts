import { withoutSessionCookies } from "./session-cookie-response";
import { AsyncLocalStorage } from "node:async_hooks";

// Node session responses run concurrently. Only the request that actually
// renewed the credential may replace the browser's renewable session cookie.
const cookiePolicy = new AsyncLocalStorage<{ readOnly: boolean }>();

export function markSessionCookieReadOnly(): void {
  const policy = cookiePolicy.getStore();
  if (policy) policy.readOnly = true;
}

export function withSessionCookiePolicy<T extends unknown[]>(handler: (...args: T) => Promise<Response>) {
  return (...args: T): Promise<Response> => cookiePolicy.run({ readOnly: false }, async () => {
    const response = await handler(...args);
    return cookiePolicy.getStore()?.readOnly ? withoutSessionCookies(response) : response;
  });
}
