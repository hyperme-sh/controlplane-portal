import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useAccountMe } from "./use-account-me";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { email: "actor@example.invalid" }, accessToken: "issuer-token" }, status: "authenticated" }),
}));

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

it("uses the owner profile ID and preserves an unavailable profile as an error", async () => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", "00000000-0000-0000-0000-000000000001");
  const userBase = process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
  const profile = { id: "persisted-profile-id", tenant_id: "tenant-id", first_name: "A", last_name: "Member", email: "actor@example.invalid", gender: "unspecified", is_active: true };
  let unavailable = false;
  server.use(http.get(`${userBase}/api/v1/me/profile`, () => unavailable
    ? HttpResponse.json({ detail: "Active tenant profile unavailable" }, { status: 404 })
    : HttpResponse.json(profile)));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}><AuthTransportProvider><TenantProvider>{children}</TenantProvider></AuthTransportProvider></QueryClientProvider>;
  const { result } = renderHook(() => useAccountMe(), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data?.id).toBe(profile.id);
  expect(result.current.data?.role).toBeUndefined();
  unavailable = true;
  await result.current.refetch();
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.error?.message).toContain("Active tenant profile unavailable");
  expect(result.current.data).toBeUndefined();
});

it.each([null, undefined])("preserves a successful legacy account with tenant %s", async tenant_id => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "false");
  const gateway = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
  server.use(http.get(`${gateway}/api/v1/account/me`, () => HttpResponse.json({
    id: "legacy-account", first_name: "Legacy", last_name: "Account", email: "legacy@example.invalid",
    gender: "other", is_active: true, created_at: "2026-01-01", updated_at: "2026-01-01", tenant_id,
    role: { id: "legacy-role", name: "admin", description: null, created_at: "2026-01-01", updated_at: "2026-01-01" },
  })));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}><AuthTransportProvider><TenantProvider>{children}</TenantProvider></AuthTransportProvider></QueryClientProvider>;
  const { result } = renderHook(() => useAccountMe(), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data?.tenant_id).toBe(tenant_id);
  expect(result.current.data?.role?.name).toBe("admin");
});
