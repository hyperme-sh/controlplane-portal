import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  useAppConfiguration,
  useSetPreferredModel,
} from "@/hooks/use-app-configuration";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://127.0.0.1:8000";

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>{children}</TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("useAppConfiguration", () => {
  it("loads app_configuration from the control-plane edge (MSW)", async () => {
    const { result } = renderHook(() => useAppConfiguration(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.host_main_domain).toBe("fsrapp.com");
    expect(result.current.data?.environment).toBe("development");
  });
});

describe("useSetPreferredModel", () => {
  it("PUTs set_model_preference on the control-plane edge", async () => {
    let path = "";
    server.use(
      http.put(
        `${GW_BASE}/api/v1/ai/set_model_preference/:model_name`,
        ({ request }) => {
          path = new URL(request.url).pathname;
          return new HttpResponse(null, { status: 204 });
        }
      )
    );
    const { result } = renderHook(() => useSetPreferredModel(), { wrapper });
    await result.current.mutateAsync("gpt-4o-mini");
    expect(path).toBe("/api/v1/ai/set_model_preference/gpt-4o-mini");
  });
});
