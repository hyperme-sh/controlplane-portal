import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AiPage } from "@/app/dashboard/ai/ai-page";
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
          <AiPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("AiPage", () => {
  it("shows usage summary and history (MSW)", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByText(/Total cost \(USD\)/i)).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText("gpt-test")).toBeInTheDocument();
    });
  });

  it("runs inference and refetches usage", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /^Run$/i }).length).toBeGreaterThan(0)
    );
    await user.click(screen.getAllByRole("button", { name: /^Run$/i })[0]!);
    await waitFor(() => {
      expect(
        screen.getByText(/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/)
      ).toBeInTheDocument();
    });
  });
});
