import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AclPage } from "@/app/dashboard/acl/acl-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

function renderAcl() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <AclPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("AclPage", () => {
  it("renders Casbin and SociACL sections with policy list (MSW)", async () => {
    renderAcl();
    await waitFor(() => {
      const titles = screen.getAllByText(/^Casbin policies$/);
      expect(titles.length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText(/SociACL predicate \(visual\)/i)).toBeInTheDocument();
  });
});
