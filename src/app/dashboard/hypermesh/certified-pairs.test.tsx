// These component tests isolate catalog/host rules; scope transport has separate contract tests.
vi.mock("@/hooks/use-accounting", () => ({
  useAccountingCapabilities: () => ({scope:{enabled:true},data:{units:["milliseconds"],operations:["reserve"]}}),
  useAccountingBalances: () => ({capabilities:{scope:{enabled:false}}}),
}));
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { HostHome } from "@/app/dashboard/hypermesh/host/host-home";
import { RenterCatalogPage } from "@/app/dashboard/hypermesh/renter/catalog/catalog-page";
import { RenterCheckoutPage } from "@/app/dashboard/hypermesh/renter/checkout/checkout-page";
import { RenterHostsPage } from "@/app/dashboard/hypermesh/renter/hosts/hosts-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";

vi.mock("@/hooks/use-account-me", () => ({ useAccountMe: () => { throw new Error("Checkout must not load or submit a tenant profile"); } }));

const HOST_A = "a6400000-0640-4000-8000-000000000001";
const HOST_B = "c1a55000-0c1a-4000-8000-000000000003";
const DIGEST = `example.invalid/model@sha256:${"ab".repeat(32)}`;

const nav = {
  pathname: "/dashboard/hypermesh/renter/hosts",
  search: new URLSearchParams(),
};

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => ({ catalogId: "certified-demo" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

function stubPortalControls(overrides: Record<string, unknown>) {
  server.use(
    http.get(`${USER_BASE}/api/v1/me/portal-controls`, () =>
      HttpResponse.json({
        org_admin: false,
        groups: [],
        can_checkout: false,
        can_see_host_status: false,
        can_see_leases: false,
        ...overrides,
      })
    )
  );
}

function renderInShell(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <HypermeshAppShell>{ui}</HypermeshAppShell>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

function pairFixtures() {
  server.use(
    http.get(`${GW_BASE}/api/v1/hypermesh/renter/hosts`, () =>
      HttpResponse.json([
        {
          device_id: HOST_A,
          public_label: "agx-large a6400000",
          class_id: "agx-large",
          certified: true,
          online: true,
          sell_state: "selling",
          certified_catalog_ids: ["certified-demo"],
        },
        {
          device_id: HOST_B,
          public_label: "agx-large c1a55000",
          class_id: "agx-large",
          certified: true,
          online: true,
          sell_state: "selling",
          certified_catalog_ids: [],
        },
      ])
    ),
    http.get(`${GW_BASE}/api/v1/hypermesh/renter/catalog`, () =>
      HttpResponse.json([
        {
          id: "certified-demo",
          certified_hosts: [
            { device_id: HOST_A, public_label: "agx-large a6400000" },
          ],
        },
        { id: "llama-3.1-8b-q4", certified_hosts: [] },
      ])
    )
  );
}

describe("certified host and model map", () => {
  it("clears the selected host and carries required protection into checkout", async () => {
    stubPortalControls({ groups: ["renter"], can_checkout: true });
    let posted: Record<string, unknown> | undefined;
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/catalog`, () => HttpResponse.json([
        { id: "protected-demo", artifact_name: "Protected demo", class_id: "agx-large", certified: true, image_digest: DIGEST, tokens_per_sec: 12, per_1k_token_cents: 20, loaded_hour_min_cents: 500 }
      ])),
      http.get(`${GW_BASE}/api/v1/hypermesh/renter/hosts`, () => HttpResponse.json([
        { device_id: HOST_A, public_label: "qualified test host", class_id: "agx-large", certified: true, online: true, sell_state: "selling", qualified_protection_modes: ["physical_memory", "confidential_execution"] }
      ])),
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, async ({ request }) => {
        posted = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ id: "test-offer", kind: "p2_loaded_model", status: "offered", class_id: "agx-large", catalog_id: "protected-demo", created_at: "2026-10-09T12:00:00Z", usage: { token_count: 0, loaded_hours: 0 } }, { status: 201 });
      })
    );
    renderInShell(<RenterCheckoutPage catalogId="protected-demo" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "qualified test host" }));
    const start = screen.getByRole("button", { name: "Reserve lease" });
    expect(start).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Physical RAM protection" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reserve lease" })).toBeDisabled());
    await user.click(await screen.findByRole("radio", { name: "qualified test host" }));
    await user.click(screen.getByRole("button", { name: "Reserve lease" }));
    await waitFor(() => expect(posted?.protection_requirements).toEqual(["physical_memory"]));
    expect(posted?.device_id).toBe(HOST_A);
    expect(posted).not.toHaveProperty("renter_user_id");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Physical RAM protection" })).toBeDisabled());
  });

  it("keeps protection filters separate and hides unqualified hosts from older servers", async () => {
    stubPortalControls({ groups: ["renter"], can_checkout: true });
    pairFixtures();
    const requests: string[][] = [];
    server.use(http.get(`${GW_BASE}/api/v1/hypermesh/renter/hosts`, ({ request }) => {
      requests.push(new URL(request.url).searchParams.getAll("protection_requirements"));
      return HttpResponse.json([{ device_id: HOST_A, public_label: "legacy unqualified host", class_id: "agx-large", certified: true, online: true, sell_state: "selling" }]);
    }));
    renderInShell(<RenterHostsPage />);
    expect(await screen.findByText("legacy unqualified host")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "Physical RAM protection" }));
    await waitFor(() => expect(requests.some((modes) => modes.join(",") === "physical_memory")).toBe(true));
    await waitFor(() => expect(screen.queryByText("legacy unqualified host")).not.toBeInTheDocument());
    await user.click(screen.getByRole("checkbox", { name: "Confidential execution" }));
    await waitFor(() => expect(requests.some((modes) => modes.length === 2)).toBe(true));
    expect(screen.getByText(/Protected modes are awaiting qualification/)).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Physical RAM protection" }));
    await user.click(screen.getByRole("checkbox", { name: "Confidential execution" }));
    expect(await screen.findByText("legacy unqualified host")).toBeInTheDocument();
  });

  afterEach(() => {
    cleanup();
    nav.pathname = "/dashboard/hypermesh/renter/hosts";
    nav.search = new URLSearchParams();
    setGatewayAuthSnapshot({
      mode: "oidc",
      accessToken: null,
      apiKey: null,
      tenantId: null,
      tokenKind: "none",
    });
  });

  it("renders the chooser with no certified chips when no pairs exist", async () => {
    stubPortalControls({ groups: ["renter"], can_checkout: true });
    nav.pathname = "/dashboard/hypermesh/renter/hosts";
    renderInShell(<RenterHostsPage />);
    await waitFor(() => {
      expect(screen.getByText("agx-large a6400000")).toBeInTheDocument();
    });
    expect(screen.getByText("Llama 3.1 8B Instruct Q4_K_M")).toBeInTheDocument();
    expect(screen.getByText("Certified demo")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: / Certified$/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Not yet certified")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    cleanup();

    nav.pathname = "/dashboard/hypermesh/renter/catalog";
    renderInShell(<RenterCatalogPage />);
    await waitFor(() => {
      expect(screen.getByText("agx-large a6400000")).toBeInTheDocument();
    });
    expect(screen.getByText("Llama 3.1 8B Instruct Q4_K_M")).toBeInTheDocument();
    expect(screen.getByText("Certified demo")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: / Certified$/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Not yet certified")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows certified chips and highlights the matching side without hiding the other", async () => {
    const user = userEvent.setup();
    stubPortalControls({ groups: ["renter"], can_checkout: true });
    pairFixtures();
    nav.pathname = "/dashboard/hypermesh/renter/hosts";
    renderInShell(<RenterHostsPage />);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Certified demo Certified" })
      ).toBeInTheDocument();
    });
    expect(screen.getByText("agx-large c1a55000")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Certified demo" }));
    const matched = document.querySelector("tr[data-certified-match='true']");
    expect(matched).not.toBeNull();
    expect(matched).toHaveTextContent("agx-large a6400000");
    expect(
      document.querySelector("tr[data-certified-match='false']")
    ).toHaveTextContent("agx-large c1a55000");
    cleanup();

    nav.pathname = "/dashboard/hypermesh/renter/catalog";
    renderInShell(<RenterCatalogPage />);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "agx-large a6400000 Certified" })
      ).toBeInTheDocument();
    });
    await user.click(
      screen.getByRole("button", { name: "agx-large a6400000 Certified" })
    );
    expect(document.getElementById("certified-demo")).toHaveAttribute(
      "data-certified-match",
      "true"
    );
    expect(document.getElementById("llama-3.1-8b-q4")).toBeInTheDocument();
    expect(document.getElementById("llama-3.1-8b-q4")).toHaveAttribute(
      "data-certified-match",
      "false"
    );
    expect(screen.queryByText("Not yet certified")).not.toBeInTheDocument();
  });

  it("keeps checkout available when a leasable combo is not a certified pair", async () => {
    const user = userEvent.setup();
    stubPortalControls({ groups: ["renter"], can_checkout: true });
    let posted: Record<string, unknown> | undefined;
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/catalog`, () =>
        HttpResponse.json([
          {
            id: "llama-3.1-8b-q4",
            artifact_name: "Llama 3.1 8B Instruct Q4_K_M",
            class_id: "agx-large",
            certified: false,
            per_1k_token_cents: 15,
            loaded_hour_min_cents: 1234,
          },
          {
            id: "certified-demo",
            artifact_name: "Certified demo",
            class_id: "agx-large",
            certified: true,
            image_digest: DIGEST,
            tokens_per_sec: 12.5,
            per_1k_token_cents: 20,
            loaded_hour_min_cents: 567,
          },
        ])
      ),
      http.get(`${GW_BASE}/api/v1/hypermesh/renter/hosts`, () =>
        HttpResponse.json([
          {
            device_id: HOST_A,
            public_label: "agx-large a6400000",
            class_id: "agx-large",
            certified: true,
            online: true,
            sell_state: "selling",
            certified_catalog_ids: [],
          },
        ])
      ),
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: "1ea5e000-0000-4000-8000-000000000002",
            kind: "p2_loaded_model",
            status: "offered",
            catalog_id: posted.catalog_id,
            class_id: "agx-large",
            device_id: posted.device_id,
            gross_cents: 1200,
            usage: { token_count: 0, loaded_hours: 0 },
            billing_record_id: "b1110000-0000-4000-8000-000000000002",
            payment_amount_atoms: 12000000,
            payment_test_credit_available: true,
            created_at: "2020-01-02T00:00:00Z",
          },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "agx-large a6400000" })).toBeInTheDocument();
    });
    expect(screen.queryByText("Not yet certified")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: / Certified$/i })
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "agx-large a6400000" }));
    expect(screen.getByText("Not yet certified")).toBeInTheDocument();
    const start = screen.getByRole("button", { name: /Reserve lease/i });
    expect(start).toBeEnabled();
    await user.click(start);
    await waitFor(() => {
      expect(posted?.catalog_id).toBe("certified-demo");
    });
    expect(posted?.device_id).toBe(HOST_A);
    expect(posted).not.toHaveProperty("renter_user_id");
    cleanup();

    nav.pathname = "/dashboard/hypermesh/renter/checkout/llama-3.1-8b-q4";
    renderInShell(<RenterCheckoutPage catalogId="llama-3.1-8b-q4" />);
    await waitFor(() => {
      expect(
        screen.getByText("Not certified yet — unavailable for lease.")
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Reserve lease/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Not yet certified")).not.toBeInTheDocument();
  });

  it("lists certified models on the host desk and stays quiet when there are none", async () => {
    stubPortalControls({
      groups: ["host"],
      can_see_host_status: true,
      can_see_leases: true,
    });
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/host-org/devices`, () => {
        return HttpResponse.json([
          {
            id: HOST_A,
            tenant_id: "00000000-0000-0000-0000-000000000001",
            class_id: "agx-large",
            host_org_id: "f1be0000-1ab5-4000-8000-000000000001",
            serial: "FYBER-AGX-01",
            path_b_state: "green",
            sell_state: "n/a",
            enrolled: true,
            last_heartbeat_at: "2020-01-02T00:00:00Z",
            last_path_b_at: "2020-01-02T00:00:00Z",
            tunnel_status: "allocated",
            tunnel_peer_set: true,
            tunnel_ack_applied: false,
            certified_catalog_ids: ["certified-demo"],
          },
          {
            id: HOST_B,
            tenant_id: "00000000-0000-0000-0000-000000000001",
            class_id: "agx-large",
            host_org_id: "f1be0000-1ab5-4000-8000-000000000001",
            serial: "FYBER-AGX-02",
            path_b_state: "never-run",
            sell_state: "n/a",
            enrolled: false,
            last_heartbeat_at: null,
            last_path_b_at: null,
            tunnel_status: "none",
            tunnel_peer_set: false,
            tunnel_ack_applied: false,
            certified_catalog_ids: [],
          },
        ]);
      })
    );
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByText("Certified demo Certified")).toBeInTheDocument();
    });
    expect(screen.getAllByText("Certified demo Certified")).toHaveLength(1);
    expect(screen.queryByText("Not yet certified")).not.toBeInTheDocument();
  });
});
