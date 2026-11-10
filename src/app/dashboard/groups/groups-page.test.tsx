import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GroupsPage } from "@/app/dashboard/groups/groups-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";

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
          <GroupsPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("GroupsPage", () => {
  afterEach(() => {
    cleanup();
  });

  it("lists groups and organizations from user-service (MSW)", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Ops")).toBeInTheDocument();
    });
    expect(screen.getByText("Acme LLC")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add member/i })).toBeInTheDocument();
  });

  it("shows empty states when the tenant has no groups or orgs", async () => {
    server.use(
      http.get(`${USER_BASE}/api/v1/groups`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 })
      ),
      http.get(`${USER_BASE}/api/v1/organizations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(
        screen.getByText("No groups for this tenant yet.")
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("No organizations for this tenant yet.")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Add a user and a group in this tenant before assigning membership/i
      )
    ).toBeInTheDocument();
  });

  it("creates an organization from the modal", async () => {
    const user = userEvent.setup();
    let posted: unknown;
    server.use(
      http.post(`${USER_BASE}/api/v1/organizations`, async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json(
          {
            id: "55555555-5555-5555-5555-555555555555",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            legal_name: "New Org",
          },
          { status: 201 }
        );
      })
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Acme LLC")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /New organization/i }));
    await user.type(screen.getByLabelText(/Legal name/i), "New Org");
    await user.click(screen.getByRole("button", { name: /^Create$/i }));
    await waitFor(() => {
      expect(posted).toEqual({ legal_name: "New Org" });
    });
  });

  it("links the identity-provider org on the selected enterprise", async () => {
    const user = userEvent.setup();
    let posted: unknown;
    server.use(
      http.get(
        `${USER_BASE}/api/v1/organizations/:organizationId/idp-links`,
        () => HttpResponse.json({ items: [] })
      ),
      http.post(
        `${USER_BASE}/api/v1/organizations/:organizationId/idp-links`,
        async ({ request }) => {
          posted = await request.json();
          return HttpResponse.json(
            {
              id: "66666666-6666-6666-6666-666666666666",
              tenant_id: "00000000-0000-0000-0000-000000000001",
              organization_id: "44444444-4444-4444-4444-444444444444",
              provider: "google",
              external_key: "acme.com",
            },
            { status: 201 }
          );
        }
      )
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Acme LLC")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("combobox", { name: "Enterprise" }));
    await user.click(await screen.findByRole("option", { name: "Acme LLC" }));
    await user.click(screen.getByRole("combobox", { name: "Provider" }));
    await user.click(await screen.findByRole("option", { name: "Google" }));
    await user.type(screen.getByLabelText(/Organization key/i), "acme.com");
    await user.click(screen.getByRole("button", { name: /^Link$/i }));
    await waitFor(() => {
      expect(posted).toEqual({ provider: "google", external_key: "acme.com" });
    });
    // Two portaled selects plus the mutation can exceed 5s on the shared runner.
  }, 15_000);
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
