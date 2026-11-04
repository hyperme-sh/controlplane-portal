import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiKeysPage } from "@/app/dashboard/api-keys/api-keys-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const KEYS_BASE =
  process.env.NEXT_PUBLIC_API_KEYS_SERVICE_URL ?? "http://127.0.0.1:8007";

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
          <ApiKeysPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("ApiKeysPage", () => {
  afterEach(() => {
    cleanup();
  });

  it("defaults purpose to renter and lists purpose when present", async () => {
    renderPage();
    const purpose = await screen.findByLabelText(/^Purpose$/i);
    expect(purpose).toHaveDisplayValue("renter");
    expect(screen.getByRole("option", { name: /^renter$/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^service$/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^ir$/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Open products \(TURN\) need purpose=service/i)
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("agent")).toBeInTheDocument();
    });
    expect(screen.getByText("aa11bb22…")).toBeInTheDocument();
    const row = screen.getByText("agent").closest("li");
    expect(row).toHaveTextContent("renter");
  });

  it("posts the selected purpose on create", async () => {
    const user = userEvent.setup();
    let posted: { purpose?: string } | undefined;
    server.use(
      http.post(`${KEYS_BASE}/api/v1/api-keys`, async ({ request }) => {
        posted = (await request.json()) as { purpose?: string };
        return HttpResponse.json(
          {
            id: "cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            key_prefix: "cc33dd44",
            name: "turn-bot",
            scopes: [],
            created_at: "2020-01-01T00:00:00Z",
            revoked_at: null,
            secret_plaintext: "secret-once",
            api_key: "cc33dd44.secret-once",
            purpose: posted.purpose ?? "renter",
          },
          { status: 201 }
        );
      })
    );
    renderPage();
    await screen.findByLabelText(/^Purpose$/i);
    await user.type(screen.getByLabelText(/^Name$/i), "turn-bot");
    await user.selectOptions(screen.getByLabelText(/^Purpose$/i), "service");
    await user.click(screen.getByRole("button", { name: /^Create$/i }));
    await waitFor(() => {
      expect(posted?.purpose).toBe("service");
    });
    expect(await screen.findByText(/Copy now:/i)).toBeInTheDocument();
  });
});
