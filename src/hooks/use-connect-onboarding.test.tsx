import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { expect, it, vi, beforeEach } from "vitest";
import { server } from "@/test/setup";
import { useConnectOnboarding, useOpenConnectOnboarding, useConnectProviderAction, useHostPayoutTerms, validateConnectLink } from "./use-connect-onboarding";
const auth = vi.hoisted(() => ({ mode: "oidc", tokenKind: "tenant_session", accessToken: "browser-token", apiKey: null, tenantId: "tenant-test" }));
vi.mock("@/lib/edge-openapi", () => ({ getEdgeAuthSnapshot: () => ({ ...auth }) }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "tenant-test" }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: auth.tokenKind, accessToken: auth.accessToken }) }));
vi.mock("./use-query-enabled", () => ({ useEdgeQueryEnabled: () => true }));
const BASE = process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";
function wrapper({ children }: { children: ReactNode }) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{children}</QueryClientProvider>; }
const link = () => ({ url: "https://connect.stripe.com/setup/secret", expires_at: new Date(Date.now()+300000).toISOString() });
beforeEach(() => { auth.tokenKind = "tenant_session"; auth.mode = "oidc"; auth.accessToken = "browser-token"; auth.tenantId = "tenant-test"; });
it("reads an authorized saved profile", async () => {
 server.use(http.get(`${BASE}/api/v1/payments/connect/onboarding`, ({ request }) => { expect(request.headers.get("Authorization")).toBe("Bearer browser-token"); return HttpResponse.json({ enabled: true, profile: null, creation_status: null }); }));
 const { result } = renderHook(useConnectOnboarding, { wrapper }); await waitFor(() => expect(result.current.isSuccess).toBe(true)); expect(result.current.data?.enabled).toBe(true);
});
it("refreshes without caller account fields", async () => {
 server.use(http.post(`${BASE}/api/v1/payments/connect/onboarding-link/refresh`, async ({ request }) => { expect(await request.text()).toBe(""); return HttpResponse.json(link()); }));
 const { result } = renderHook(useOpenConnectOnboarding, { wrapper }); expect(await result.current.mutateAsync(null)).toContain("https://connect.stripe.com/");
});
it("refuses unverified browser credentials before fetching", async () => { auth.tokenKind = "oidc"; const { result } = renderHook(useOpenConnectOnboarding, { wrapper }); await expect(result.current.mutateAsync(null)).rejects.toThrow("Authenticated host session required"); });
it("refuses a response after the tenant session changes", async () => {
 server.use(http.post(`${BASE}/api/v1/payments/connect/onboarding-link/refresh`, () => { auth.accessToken = "different-session"; return HttpResponse.json(link()); }));
 const { result } = renderHook(useOpenConnectOnboarding, { wrapper }); await expect(result.current.mutateAsync(null)).rejects.toThrow("session changed");
});
it.each(["https://evil.test/link", "http://connect.stripe.com/link", "https://user:pass@connect.stripe.com/link", "https://connect.stripe.com/link#fragment"])("refuses unsafe link %s", url => { expect(() => validateConnectLink({ ...link(), url })).toThrow(); });
it("refuses expired links", () => expect(() => validateConnectLink({ ...link(), expires_at: "2000-01-01T00:00:00Z" })).toThrow());

it("reads provider status without caller account selection", async () => {
 server.use(http.get(`${BASE}/api/v1/payments/connect/status`, ({ request }) => { expect(request.headers.get("Authorization")).toBe("Bearer browser-token"); return HttpResponse.json({ capability_status: "active", live_transfers_enabled: false }); }));
 const { result } = renderHook(useConnectProviderAction, { wrapper }); expect(await result.current.mutateAsync("status")).toMatchObject({ capability_status: "active", live_transfers_enabled: false });
});
it("opens an account-specific dashboard link", async () => {
 server.use(http.post(`${BASE}/api/v1/payments/connect/dashboard-link`, async ({ request }) => { expect(await request.text()).toBe(""); return HttpResponse.json({ url: "https://stripe.com/express/singleUse" }); }));
 const { result } = renderHook(useConnectProviderAction, { wrapper }); expect(await result.current.mutateAsync("dashboard-link")).toEqual({ url: "https://stripe.com/express/singleUse" });
});
it.each(["http://stripe.com/express/a", "https://evil.test/express/a", "https://stripe.com/other/a", "https://user@stripe.com/express/a"])("refuses unsafe dashboard %s", async url => {
 server.use(http.post(`${BASE}/api/v1/payments/connect/dashboard-link`, () => HttpResponse.json({ url })));
 const { result } = renderHook(useConnectProviderAction, { wrapper }); await expect(result.current.mutateAsync("dashboard-link")).rejects.toThrow("Invalid dashboard link");
});
it("refuses dashboard response after session changes", async () => {
 server.use(http.post(`${BASE}/api/v1/payments/connect/dashboard-link`, () => { auth.accessToken = "changed"; return HttpResponse.json({ url: "https://stripe.com/express/a" }); }));
 const { result } = renderHook(useConnectProviderAction, { wrapper }); await expect(result.current.mutateAsync("dashboard-link")).rejects.toThrow("session changed");
});

it("uses native enrollment without a redirect or caller account selection", async () => {
 const profile = { legal_type: "individual" as const, country: "US", state: "CA" };
 server.use(http.post(`${BASE}/api/v1/payments/connect/enrollment`, async ({ request }) => {
  expect(request.headers.get("Authorization")).toBe("Bearer browser-token");
  expect(await request.json()).toEqual(profile);
  return HttpResponse.json({ creation_status: "bound", live_transfers_enabled: true });
 }));
 const { result } = renderHook(() => useOpenConnectOnboarding("original", true), { wrapper });
 expect(await result.current.mutateAsync(profile)).toBeNull();
 await expect(result.current.mutateAsync(null)).rejects.toThrow("saved profile");
});
it("accepts the same native enrollment flow in TEST and sends the requested contact email", async () => {
 const profile = { legal_type: "individual" as const, country: "US", state: "CA" };
 server.use(http.post(`${BASE}/api/v1/payments/connect/enrollment`, async ({ request }) => {
  expect(await request.json()).toEqual({ ...profile, contact_email: "owner@example.com" });
  return HttpResponse.json({ creation_status: "bound", live_transfers_enabled: false });
 }));
 const { result } = renderHook(() => useOpenConnectOnboarding("original", "test", { email: "owner@example.com" }), { wrapper });
 await expect(result.current.mutateAsync(profile)).resolves.toBeNull();
});
it.each([
 { creation_status: "pending_creation", live_transfers_enabled: true },
 { creation_status: "bound", live_transfers_enabled: false },
 { creation_status: "bound" },
])("refuses incomplete native enrollment %j", async body => {
 server.use(http.post(`${BASE}/api/v1/payments/connect/enrollment`, () => HttpResponse.json(body)));
 const { result } = renderHook(() => useOpenConnectOnboarding("original", true), { wrapper });
 await expect(result.current.mutateAsync({ legal_type: "individual", country: "US", state: "CA" })).rejects.toThrow("unavailable");
});
it("refuses native enrollment after the tenant changes", async () => {
 server.use(http.post(`${BASE}/api/v1/payments/connect/enrollment`, () => {
  auth.tenantId = "other";
  return HttpResponse.json({ creation_status: "bound", live_transfers_enabled: true });
 }));
 const { result } = renderHook(() => useOpenConnectOnboarding("original", true), { wrapper });
 await expect(result.current.mutateAsync({ legal_type: "individual", country: "US", state: "CA" })).rejects.toThrow("session changed");
});

it("accepts only the displayed version and recipient binding through the owner session", async () => {
 const path = `${BASE}/api/v1/payments/connect/onboarding/payout-terms`;
 const terms = { terms_version: "host-payout-v1", terms_text: "Account authorization terms",
  recipient_binding: "binding", recipient_account_id: "acct_bound", accepted: false, skip_cycle: null };
 let accepted = false;
 const posted = vi.fn();
 server.use(
  http.get(path, ({ request }) => {
   expect(request.headers.get("Authorization")).toBe("Bearer browser-token");
   return HttpResponse.json({ ...terms, accepted });
  }),
  http.post(path, async ({ request }) => {
   posted(await request.json());
   accepted = true;
   return HttpResponse.json({ ...terms, accepted });
  }),
 );
 const { result } = renderHook(() => useHostPayoutTerms("host-terms"), { wrapper });
 await waitFor(() => expect(result.current.terms.data).toEqual(terms));
 expect(posted).not.toHaveBeenCalled();
 await result.current.save.mutateAsync({ terms });
 expect(posted).toHaveBeenCalledWith({ terms_version: "host-payout-v1", recipient_binding: "binding", accept: true });
});
