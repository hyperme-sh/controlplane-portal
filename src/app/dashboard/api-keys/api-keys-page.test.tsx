import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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

let scope = "org-a";
vi.mock("@/components/configured-scope-sync", () => ({
  useSelectedKeyScope: () => scope,
  useSelectedAdminNetwork: () => null,
}));
vi.mock("@/hooks/use-portal-controls", () => ({
  usePortalControls: () => ({ data: { org_admin: true, can_checkout: true } }),
}));

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const tree = () => (
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <ApiKeysPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  return () => view.rerender(tree());
}

describe("ApiKeysPage", () => {
  afterEach(() => {
    cleanup();
    scope = "org-a";
  });

  it("defaults purpose to renter and lists purpose when present", async () => {
    renderPage();
    const purpose = await screen.findByLabelText(/^Purpose$/i);
    expect(purpose).toHaveDisplayValue("Rental access");
    expect(
      screen.getByRole("option", { name: /^Rental access$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: /^Service integration$/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: /^ir$/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/current organization/i)).toBeInTheDocument();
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
          { status: 201 },
        );
      }),
    );
    const rerender = renderPage();
    await screen.findByLabelText(/^Purpose$/i);
    await user.type(screen.getByLabelText(/^Name$/i), "turn-bot");
    await user.selectOptions(screen.getByLabelText(/^Purpose$/i), "service");
    screen.getByRole("button", { name: "Create key" }).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(posted?.purpose).toBe("service");
    });
    expect(await screen.findByText("cc33dd44.secret-once")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Copy key" }));
    expect(await navigator.clipboard.readText()).toBe("cc33dd44.secret-once");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.queryByText("cc33dd44.secret-once")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Create key" }));
    expect(await screen.findByText("cc33dd44.secret-once")).toBeVisible();
    scope = "org-b";
    rerender();
    expect(screen.queryByText("cc33dd44.secret-once")).toBeNull();
  });
  it("retries a failed list read before showing an empty list", async () => {
    let failed = true;
    server.use(
      http.get(`${KEYS_BASE}/api/v1/api-keys`, () =>
        failed
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json([]),
      ),
    );
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load");
    expect(screen.queryByText("No API keys yet.")).toBeNull();
    failed = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No API keys yet.")).toBeVisible();
  });
  it("names the key and sends a revoke request only after confirmation", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.delete(`${KEYS_BASE}/api/v1/api-keys/:id`, () => {
        calls++;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    const row = within((await screen.findByText("agent")).closest("li")!);
    await user.click(row.getByRole("button", { name: "Revoke" }));
    expect(
      screen.getByRole("group", { name: "Confirm revocation" }),
    ).toHaveTextContent("agent (aa11bb22…)");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls).toBe(0);
    await user.click(row.getByRole("button", { name: "Revoke" }));
    await user.click(
      screen.getByRole("button", { name: "Confirm revocation" }),
    );
    expect(await screen.findByText("Key revoked.")).toBeVisible();
    expect(calls).toBe(1);
  });
});
