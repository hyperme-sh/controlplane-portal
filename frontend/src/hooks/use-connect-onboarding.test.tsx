import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { expect, it, vi, beforeEach } from "vitest";
import { server } from "@/test/setup";
import { useConnectOnboarding, useOpenConnectOnboarding, validateConnectLink } from "./use-connect-onboarding";
const auth = vi.hoisted(() => ({ mode: "oidc", tokenKind: "tenant_session", accessToken: "browser-token", apiKey: null, tenantId: "tenant-test" }));
vi.mock("@/lib/edge-openapi", () => ({ getEdgeAuthSnapshot: () => ({ ...auth }) }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "tenant-test" }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: auth.tokenKind }) }));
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
