import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UsersPage } from "@/app/dashboard/users/users-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <UsersPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("UsersPage", () => {
  it("loads paginated users from user-service (MSW)", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    });
  });
});


it("disables group creation when scoped owners cannot supply role choices", async () => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", "00000000-0000-0000-0000-000000000001");
  try {
    renderPage();
    await waitFor(() => expect(screen.getByRole("button", { name: "New group" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "New group" })).toHaveAttribute("title", "Group creation requires available role choices");
  } finally { vi.unstubAllEnvs(); }
});
