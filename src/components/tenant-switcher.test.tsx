import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TenantSwitcher } from "./tenant-switcher";
import { TenantVersionLabel } from "./tenant-version-label";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider, TENANT_STORAGE_KEY } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function renderSwitcher(footer?: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const spy = vi.spyOn(queryClient, "invalidateQueries");
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthTransportProvider>
        <TenantProvider>
          <TenantSwitcher />
          {footer}
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
  return { ...view, queryClient, spy };
}

async function openTenantSelect() {
  const trigger = await screen.findByRole("combobox", { name: "Current tenant" });
  await userEvent.click(trigger);
  return trigger;
}

describe("TenantSwitcher", () => {
  it("updates the selected tenant version within the existing Portal session", async () => {
    const first = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001";
    const second = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002";
    vi.stubEnv("NEXT_PUBLIC_TENANT_PICKER", "true");
    vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", first);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json([
      {id: first, name: "Cedar", switchScope: true},
      {id: second, name: "Birch", switchScope: true},
    ])));

    renderSwitcher(<TenantVersionLabel versions={{[first]: "1.2.3", [second]: "4.5.6"}} landingTenantId={first} />);
    const picker = await screen.findByRole("combobox", {name: "Switch tenant"});
    expect(picker).toHaveValue(first);
    expect(screen.getByText("Tenant version 1.2.3")).toBeInTheDocument();

    await userEvent.selectOptions(picker, second);
    expect(picker).toHaveValue(second);
    expect(screen.getByText("Tenant version 4.5.6")).toBeInTheDocument();

    await userEvent.selectOptions(picker, first);
    expect(picker).toHaveValue(first);
    expect(screen.getByText("Tenant version 1.2.3")).toBeInTheDocument();
  });

  it("lists tenants from GET /api/v1/tenants", async () => {
    localStorage.clear();
    const { unmount } = renderSwitcher();
    await openTenantSelect();
    expect(await screen.findByRole("option", { name: "Acme" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Globex" })).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: /Demo tenant/i })
    ).not.toBeInTheDocument();
    unmount();
  });

  it("shows an empty state when the API returns no tenants", async () => {
    localStorage.clear();
    server.use(
      http.get(`${GW_BASE}/api/v1/tenants/`, () =>
        HttpResponse.json({
          tenants: [],
          skip: 0,
          limit: 100,
          total: 0,
          has_previous: false,
          has_next: false,
        })
      )
    );
    const { unmount } = renderSwitcher();
    await waitFor(() => {
      expect(screen.getByText("No tenants")).toBeInTheDocument();
    });
    expect(screen.queryByText("Acme")).not.toBeInTheDocument();
    unmount();
  });

  it("invalidates TanStack Query cache when tenant changes", async () => {
    localStorage.clear();
    const { spy, unmount } = renderSwitcher();
    await openTenantSelect();
    await userEvent.click(await screen.findByRole("option", { name: "Acme" }));
    expect(spy).toHaveBeenCalled();
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001"
    );
    unmount();
  });

  it("creates a tenant via POST /api/v1/tenants and selects it", async () => {
    localStorage.clear();
    let created = false;
    server.use(
      http.get(`${GW_BASE}/api/v1/tenants/`, () =>
        HttpResponse.json({
          tenants: created
            ? [
                {
                  id: "cccccccc-cccc-cccc-cccc-cccccccc0003",
                  name: "Initech",
                  subdomain: "initech.fsrapp.com",
                  is_active: true,
                  custom_domain: null,
                  custom_domain_status: "failed",
                  features: [],
                  subscription_id: null,
                  created_at: "2020-01-01T00:00:00Z",
                  updated_at: "2020-01-01T00:00:00Z",
                },
              ]
            : [],
          skip: 0,
          limit: 100,
          total: created ? 1 : 0,
          has_previous: false,
          has_next: false,
        })
      ),
      http.post(`${GW_BASE}/api/v1/tenants/`, async ({ request }) => {
        const body = (await request.json()) as {
          name: string;
          subdomain: string;
        };
        expect(body.name).toBe("Initech");
        expect(body.subdomain).toBe("initech.fsrapp.com");
        created = true;
        return HttpResponse.json(
          { id: "cccccccc-cccc-cccc-cccc-cccccccc0003" },
          { status: 201 }
        );
      })
    );

    const { unmount } = renderSwitcher();
    await waitFor(() => {
      expect(screen.getByText("No tenants")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    await userEvent.type(screen.getByLabelText("Name"), "Initech");
    await userEvent.type(screen.getByLabelText("Subdomain"), "initech");
    await userEvent.type(
      screen.getByLabelText("Admin email"),
      "admin@initech.test"
    );
    await userEvent.type(screen.getByLabelText("First name"), "Ada");
    await userEvent.type(screen.getByLabelText("Last name"), "Lovelace");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(
        "cccccccc-cccc-cccc-cccc-cccccccc0003"
      );
    });
    await waitFor(() => {
      expect(screen.queryByText("No tenants")).not.toBeInTheDocument();
    });
    await openTenantSelect();
    expect(
      await screen.findByRole("option", { name: "Initech" })
    ).toBeInTheDocument();
    unmount();
  });
});
