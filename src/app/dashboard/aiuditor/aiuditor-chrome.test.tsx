import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AiuditorHome } from "@/app/dashboard/aiuditor/aiuditor-home";
import { AiuditorKeysPage } from "@/app/dashboard/aiuditor/keys/keys-page";
import { AiuditorOrgPage } from "@/app/dashboard/aiuditor/org/org-page";
import { isStandingOrgGroup } from "@/app/dashboard/aiuditor/org/standing-groups";
import { AiuditorInboxPage } from "@/app/dashboard/aiuditor/inbox/inbox-page";
import * as exportJson from "@/app/dashboard/aiuditor/export-json";
import { AiuditorConnectionsPage } from "@/app/dashboard/aiuditor/connections/connections-page";
import { AiuditorContractsPage } from "@/app/dashboard/aiuditor/contracts/contracts-page";
import { AiuditorViolationsPage } from "@/app/dashboard/aiuditor/violations/violations-page";
import { AiuditorServicesPage } from "@/app/dashboard/aiuditor/services/services-page";
import { AiuditorPolicyPage } from "@/app/dashboard/aiuditor/policy/policy-page";
import { AiuditorReceiptsPage } from "@/app/dashboard/aiuditor/receipts/receipts-page";
import { AiuditorAppShell } from "@/app/dashboard/aiuditor/app-shell";
import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { HypermeshPortal } from "@/app/dashboard/hypermesh/hypermesh-portal";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const PAY_BASE =
  process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";

const nav = {
  pathname: "/dashboard/aiuditor",
  search: new URLSearchParams(),
};

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => ({ id: "1ea5e000-0000-4000-8000-000000000001" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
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
        can_invite_members: false,
        can_assign_group: false,
        can_mint_keys: false,
        can_checkout: false,
        can_see_host_status: false,
        can_see_leases: false,
        can_use_ir_door: false,
        can_export_ir_receipts: false,
        ...overrides,
      })
    )
  );
}

function renderInShell(ui: ReactNode, shell: "hypermesh" | "aiuditor" = "aiuditor") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const frame =
    shell === "hypermesh" ? (
      <HypermeshAppShell>{ui}</HypermeshAppShell>
    ) : (
      <AiuditorAppShell>{ui}</AiuditorAppShell>
    );
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <DashboardShell>{frame}</DashboardShell>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("AIuditor portal chrome", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
    localStorage.removeItem("hypermesh-ground");
    localStorage.removeItem("hypermesh-reader");
    localStorage.removeItem("hypermesh-last-role");
    nav.pathname = "/dashboard/aiuditor";
    nav.search = new URLSearchParams();
  });

  const lists = [
    ["Inbox", AiuditorInboxPage, "/api/v1/aiuditor/approvals", "No held asks."],
    ["Policy", AiuditorPolicyPage, "/api/v1/aiuditor/policies", "No rules. Renter chat is not classified by policy."],
    ["Connections", AiuditorConnectionsPage, "/api/v1/aiuditor/connections", "No connections."],
    ["Contracts", AiuditorContractsPage, "/api/v1/aiuditor/contracts", "No contracts."],
    ["Violations", AiuditorViolationsPage, "/api/v1/aiuditor/violations", "No violations."],
  ] as const;

  it.each(lists)("shows a successful empty %s list", async (_label, Page, path, empty) => {
    stubPortalControls({ org_admin: true });
    server.use(http.get(`${GW_BASE}${path}`, () => HttpResponse.json([])));
    renderInShell(<Page />);
    expect(await screen.findByText(empty)).toBeInTheDocument();
  });

  it.each(lists.flatMap(row => [403, 503].map(status => [...row, status] as const)))(
    "keeps failed %s reads distinct from empty results (%s)",
    async (_label, Page, path, empty, status) => {
      stubPortalControls({ org_admin: true });
      let reads = 0;
      let writes = 0;
      server.use(http.all(`${GW_BASE}${path}`, ({ request }) => {
        if (request.method !== "GET") { writes++; return HttpResponse.json({}); }
        reads++;
        return reads === 1 ? HttpResponse.json({ detail: "Unavailable" }, { status }) : HttpResponse.json([]);
      }));
      renderInShell(<Page />);
      expect(await screen.findByRole("button", { name: "Retry list" })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(status === 403 ? "denied" : "could not be loaded");
      expect(screen.queryByText(empty)).not.toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole("button", { name: "Retry list" }));
      expect(await screen.findByText(empty)).toBeInTheDocument();
      expect(reads).toBe(2);
      expect(writes).toBe(0);
    }
  );

  it.each([403, 503])("preserves export-history failure status %s", async status => {
    vi.stubEnv("NEXT_PUBLIC_HYPERMESH_GATEWAY_URL", "http://127.0.0.1:8011");
    stubPortalControls({ can_export_ir_receipts: true });
    server.use(http.get("http://127.0.0.1:8011/v1/ir/receipts", () => HttpResponse.json({}, { status })));
    renderInShell(<AiuditorReceiptsPage />);
    expect(await screen.findByRole("button", { name: "Retry list" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(status === 403 ? "denied" : "could not be loaded");
    expect(screen.queryByRole("button", { name: "Export JSON" })).not.toBeInTheDocument();
  });

  it("waits for access and never presents an unresolved permission read as denial", async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    server.use(http.get(`${USER_BASE}/api/v1/me/portal-controls`, async () => {
      await pending;
      return HttpResponse.json({ org_admin: false, groups: [] });
    }));
    renderInShell(<AiuditorInboxPage />);
    expect(await screen.findByText("Loading access…")).toBeInTheDocument();
    expect(screen.queryByText("No held asks.")).not.toBeInTheDocument();
    finish();
    expect(await screen.findByText("You do not have access to this AIuditor list.")).toBeInTheDocument();
  });

  it("keeps IR door off the Hypermesh desk and on AIuditor chrome", async () => {
    stubPortalControls({
      org_admin: true,
      can_mint_keys: true,
      can_see_leases: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/hypermesh";
    renderInShell(<HypermeshPortal />, "hypermesh");
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /^AIuditor$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Overview$/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^IR door$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^AIuditor$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^AIuditor$/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor"
    );
    expect(
      screen.queryByRole("link", { name: /^Connections$/i })
    ).not.toBeInTheDocument();
  });

  it("labels grant, IR receipts, and IR keys on the AIuditor home", async () => {
    stubPortalControls({
      org_admin: true,
      can_invite_members: true,
      can_assign_group: true,
      can_mint_keys: true,
      can_see_leases: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor";
    renderInShell(<AiuditorHome />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Open IR receipts/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^AIuditor$/i })).toBeInTheDocument();
    expect(screen.getByText(/Role global/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Hypermesh$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh"
    );
    expect(screen.getByRole("heading", { name: /^AIuditor door$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open IR receipts/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/receipts"
    );
    expect(screen.getByRole("link", { name: /Open IR keys/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/keys"
    );
    expect(screen.getByRole("link", { name: /Open org/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/org"
    );
    expect(screen.getByRole("link", { name: /Open connections/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/connections"
    );
    expect(screen.getByRole("link", { name: /Open inbox/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/inbox"
    );
    expect(screen.getByRole("link", { name: /Open policy/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/policy"
    );
    expect(screen.getByRole("link", { name: /Open contracts/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/contracts"
    );
    expect(screen.getByRole("link", { name: /Open services/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/services"
    );
    expect(screen.getByRole("link", { name: /Open violations/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor/violations"
    );
    expect(screen.queryByText(/hyperme\.sh/i)).not.toBeInTheDocument();
  });

  it("resolves a held ask from the AIuditor inbox", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/inbox";
    renderInShell(<AiuditorInboxPage />);
    await waitFor(() => {
      expect(screen.getByText("renter@example.com")).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Inbox$/i })).toBeInTheDocument();
    expect(screen.getByText("incident_triage")).toBeInTheDocument();
    expect(screen.queryByText(/secret prompt/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Allow once/i }));
    expect(screen.queryByText(/fyber\.auditor/i)).not.toBeInTheDocument();
  });

  it("adds a renter hold rule on AIuditor policy", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/policy";
    renderInShell(<AiuditorPolicyPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Remove/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Policy$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add rule/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^renter$/i })).toBeInTheDocument();
    expect(screen.queryByText(/fyber\.auditor/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add rule/i }));
  });

  it("signs a draft spine contract on AIuditor contracts", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/contracts";
    renderInShell(<AiuditorContractsPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Sign$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Contracts$/i })).toBeInTheDocument();
    expect(screen.getByText("stripe")).toBeInTheDocument();
    expect(screen.queryByText(/fyber\.auditor/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Sign$/i }));
  });

  it("exports grant JSON without prompt bodies from AIuditor contracts", async () => {
    const user = userEvent.setup();
    const download = vi.spyOn(exportJson, "downloadJson");
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/contracts";
    renderInShell(<AiuditorContractsPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Export JSON/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/secret prompt/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/fyber\.auditor/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Export JSON/i }));
    await waitFor(() => {
      expect(download).toHaveBeenCalled();
    });
    const [filename, data] = download.mock.calls[0];
    expect(filename).toBe("aiuditor-grants.json");
    expect(JSON.stringify(data)).not.toMatch(/secret prompt|ticket|credential/i);
    download.mockRestore();
  });

  it("lists P1, P2, and a provider on AIuditor services", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/services";
    renderInShell(<AiuditorServicesPage />);
    await waitFor(() => {
      expect(screen.getByText("AGX reserved box")).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Services$/i })).toBeInTheDocument();
    expect(screen.getByText("Llama 8B")).toBeInTheDocument();
    expect(screen.getByText("Hosted chat")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^hypermesh_class$/i })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(3)
    expect(screen.queryByRole("option", { name: /^turn$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /oracle/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /payment/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/fyber\.auditor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/hyperme\.sh/i)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Title$/i), "Second AGX");
    await user.type(screen.getByLabelText(/^Class id$/i), "agx-large");
    await user.click(screen.getByRole("button", { name: /Add service/i }));
    await user.type(screen.getByLabelText(/^Renter$/i), "acme-renter");
    const allocateButtons = screen.getAllByRole("button", { name: /^Allocate$/i });
    await user.click(allocateButtons[2]);
    await waitFor(() => {
      expect(screen.getByText(/Signed eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Open USDC lease/i })).not.toBeInTheDocument();
  });

  it("pays a host allocation's USDC lease from the services page", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    let settled: string | null = null;
    server.use(
      http.post(`${GW_BASE}/api/v1/aiuditor/catalog/:id/allocate`, ({ params }) =>
        HttpResponse.json(
          {
            service_id: params.id,
            connection_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            backend: "hypermesh_class",
            lease_id: "abababab-abab-4bab-8bab-abababababab",
            purpose: "renter",
            exp: "2026-10-20T00:00:00Z",
            billing_record_id: "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd",
            payment_amount_atoms: 12_000_000,
            payment_test_credit_available: true,
            contract: {
              id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
              status: "signed",
              until: "2026-10-20T00:00:00Z",
            },
          },
          { status: 201 }
        )
      ),
      http.post(
        `${PAY_BASE}/api/v1/payments/usdc/lease-payments/:billing_record_id/test-credit`,
        ({ params }) => {
          settled = String(params.billing_record_id);
          return HttpResponse.json({
            billing_record_id: settled,
            status: "succeeded",
            amount_cents: 1200,
            amount_atoms: 12_000_000,
            chain_id: 84532,
            test_credit_available: true,
          });
        }
      )
    );
    nav.pathname = "/dashboard/aiuditor/services";
    renderInShell(<AiuditorServicesPage />);
    await waitFor(() => {
      expect(screen.getByText("AGX reserved box")).toBeInTheDocument();
    });
    await user.type(screen.getByLabelText(/^Renter$/i), "acme-renter");
    await user.click(screen.getAllByRole("button", { name: /^Allocate$/i })[0]);
    const pay = await screen.findByRole("button", { name: /Pay with test USDC credit/i });
    expect(screen.getByText(/USDC payment of 12\.00 USDC/i)).toBeInTheDocument();
    await user.click(pay);
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Paid 12\.00 USDC/i);
    });
    expect(settled).toBe("cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd");
  });

  it("lists host and provider connections without credentials", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/connections";
    renderInShell(<AiuditorConnectionsPage />);
    await waitFor(() => {
      expect(screen.getByText("https://provider.example/v1")).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Connections$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Assign lease/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mint IR/i })).toBeInTheDocument();
    expect(screen.getByText("classify hop")).toBeInTheDocument();
    expect(screen.queryByText(/hashed-only/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/fyber\.auditor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/hyperme\.sh/i)).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/^Device id$/i),
      "a6400000-0640-4000-8000-000000000001"
    );
    await user.click(screen.getByRole("button", { name: /Add connection/i }));
    await user.click(screen.getByRole("button", { name: /Mint IR/i }));
    await waitFor(() => {
      expect(screen.getByText(/IR grant ir/i)).toBeInTheDocument();
    });
  });

  it("carries an owned contract selection through validation failure and back to context", async () => {
    stubPortalControls({ org_admin: true });
    const contracts = ["first", "second"].map(id => ({ id, parties: [{ role: "renter", subject: `${id}@example.invalid` }], meters: ["wall_time"], rail: "stripe", status: "signed", until: "2026-12-01T00:00:00Z" }));
    let filed: string | undefined;
    server.use(
      http.get(`${GW_BASE}/api/v1/aiuditor/contracts`, () => HttpResponse.json(contracts)),
      http.get(`${GW_BASE}/api/v1/aiuditor/violations`, () => HttpResponse.json([{ id: "violation", contract_id: "second", kind: "term", action: "stop", reason: "Review requested" }])),
      http.post(`${GW_BASE}/api/v1/aiuditor/contracts/:id/violations`, ({ params }) => { filed = String(params.id); return HttpResponse.json({}, { status: 422 }); })
    );
    nav.pathname = "/dashboard/aiuditor/violations";
    nav.search = new URLSearchParams({ contract: "second" });
    renderInShell(<AiuditorViolationsPage />);
    const choice = await screen.findByRole("combobox", { name: "Contract" });
    expect(choice).toHaveValue("second");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Reason"), "Keep this explanation");
    await user.click(screen.getByRole("button", { name: "File violation" }));
    await screen.findByText(/The violation could not be filed/);
    expect(filed).toBe("second");
    expect(choice).toHaveValue("second");
    expect(screen.getByLabelText("Reason")).toHaveValue("Keep this explanation");
    expect(screen.getByRole("link", { name: "View selected contract context" })).toHaveAttribute("href", "/dashboard/aiuditor/contracts?contract=second");
    expect(screen.getByRole("link", { name: "renter: second@example.invalid" })).toHaveAttribute("href", "/dashboard/aiuditor/contracts?contract=second");
    cleanup();
    nav.pathname = "/dashboard/aiuditor/contracts";
    renderInShell(<AiuditorContractsPage />);
    const context = await screen.findByRole("region", { name: "Selected contract" });
    expect(context).toHaveTextContent("second@example.invalid");
    expect(context).not.toHaveTextContent("first@example.invalid");
    expect(screen.getByRole("link", { name: "Review violations for this contract" })).toHaveAttribute("href", "/dashboard/aiuditor/violations?contract=second");
  });

  it("refuses a foreign contract selection without lookup or fallback", async () => {
    stubPortalControls({ org_admin: true });
    let foreignReads = 0;
    server.use(http.get(`${GW_BASE}/api/v1/aiuditor/contracts/foreign-contract`, () => { foreignReads++; return HttpResponse.json({ private_name: "Hidden contract" }); }));
    nav.pathname = "/dashboard/aiuditor/violations";
    nav.search = new URLSearchParams({ contract: "foreign-contract" });
    renderInShell(<AiuditorViolationsPage />);
    await screen.findByText("Contract unavailable. Choose an accessible contract.");
    expect(screen.getByRole("button", { name: "File violation" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Evaluate" })).toBeDisabled();
    expect(screen.queryByText("Hidden contract")).not.toBeInTheDocument();
    expect(foreignReads).toBe(0);
    cleanup();
    nav.pathname = "/dashboard/aiuditor/contracts";
    renderInShell(<AiuditorContractsPage />);
    await screen.findByText("Contract unavailable.");
    expect(screen.queryByRole("link", { name: "Review violations for this contract" })).not.toBeInTheDocument();
    expect(foreignReads).toBe(0);
  });

  it("lists and files violations without a chain court", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/violations";
    renderInShell(<AiuditorViolationsPage />);
    await waitFor(() => {
      expect(screen.getByText("until passed")).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Violations$/i })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: /^term$/i })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: /^refund$/i })).toBeInTheDocument();
    expect(screen.getByText(/not an on-chain court/i)).toBeInTheDocument();
    expect(screen.queryByText(/fyber\.auditor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/hyperme\.sh/i)).not.toBeInTheDocument();
    await user.selectOptions(
      screen.getByLabelText(/^Contract$/i),
      "ffffffff-ffff-4fff-8fff-ffffffffffff"
    );
    await user.click(screen.getByRole("button", { name: /File violation/i }));
    await user.click(screen.getByRole("button", { name: /^Evaluate$/i }));
  });

  it("exports IR receipts from the AIuditor receipts page", async () => {
    vi.stubEnv("NEXT_PUBLIC_HYPERMESH_GATEWAY_URL", "http://127.0.0.1:8011");
    stubPortalControls({
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/receipts";
    renderInShell(<AiuditorReceiptsPage />);
    await waitFor(() => {
      expect(screen.getByText("incident_triage")).toBeInTheDocument();
    });
    expect(screen.getByText("allow")).toBeInTheDocument();
    expect(screen.getByText("hold")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export JSON/i })).toBeInTheDocument();
    expect(screen.queryByText(/secret prompt/i)).not.toBeInTheDocument();
  });

  it("mints purpose=ir on AIuditor keys and not renter|service", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      can_mint_keys: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/keys";
    renderInShell(<AiuditorKeysPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Mint IR key/i })).toBeInTheDocument();
    });
    expect(screen.getByText("ir-bot")).toBeInTheDocument();
    expect(screen.queryByText("agent")).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^renter$/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Mint IR key/i }));
    await waitFor(() => {
      expect(screen.getByText(/Copy now: cc33dd44.secret-once/i)).toBeInTheDocument();
    });
  });

  it("distinguishes denied and unavailable directory lists from empty results", async () => {
    server.use(
      http.get(`${USER_BASE}/api/v1/users`, () => HttpResponse.json({}, { status: 403 })),
      http.get(`${USER_BASE}/api/v1/groups`, () => HttpResponse.json({}, { status: 503 })),
    );
    renderInShell(<AiuditorOrgPage />);
    expect(await screen.findByText("You don’t have permission to view members in this scope.")).toBeVisible();
    expect(await screen.findByText("Couldn’t load groups. Try again later.")).toBeVisible();
    expect(screen.queryByText("No standing groups in this tenant.")).toBeNull();
  });

  it("invites and assigns standing groups on AIuditor org, not Ops", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      org_admin: true,
      can_invite_members: true,
      can_assign_group: true,
    });
    nav.pathname = "/dashboard/aiuditor/org";
    renderInShell(<AiuditorOrgPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Invite member/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Org$/i })).toBeInTheDocument();
    expect(screen.getAllByText("alice@example.com").length).toBeGreaterThan(0);
    expect(screen.getByRole("option", { name: /^host$/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^renter$/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^ir$/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^Ops$/i })).not.toBeInTheDocument();
    expect(isStandingOrgGroup("ir_export")).toBe(true);
    expect(isStandingOrgGroup("Ops")).toBe(false);
    await user.type(screen.getByLabelText(/^Email$/i), "guest@example.com");
    await user.type(screen.getByLabelText(/^First name$/i), "Guest");
    await user.type(screen.getByLabelText(/^Last name$/i), "User");
    await user.click(screen.getByRole("button", { name: /Invite member/i }));
    await user.selectOptions(screen.getByLabelText(/^Member$/i), "11111111-1111-1111-1111-111111111111");
    await user.selectOptions(screen.getByLabelText(/^Group$/i), "22222222-2222-2222-2222-222222222204");
    await user.click(screen.getByRole("button", { name: /Assign group/i }));
  });

  it("confirms the named group and tenant separately and reports a failed deletion", async () => {
    const user = userEvent.setup();
    const tenant = "00000000-0000-0000-0000-000000000001";
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", tenant);
    stubPortalControls({ org_admin: true, can_invite_members: true, can_assign_group: true });
    const groupDelete = vi.fn(() => new HttpResponse(null, { status: 204 }));
    const userDelete = vi.fn(() => new HttpResponse(null, { status: 403 }));
    server.use(
      http.delete(`${USER_BASE}/api/v1/users/:user/groups/:group`, groupDelete),
      http.delete(`${USER_BASE}/api/v1/users/:user`, userDelete)
    );
    const errorToast = vi.spyOn((await import("sonner")).toast, "error");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      renderInShell(<AiuditorOrgPage />);
      const group = (await screen.findAllByRole("button", { name: "Remove from group" }))[0];
      const deactivate = (await screen.findAllByRole("button", { name: "Deactivate tenant user" }))[0];
      await user.click(group);
      expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/Remove alice@example.com from the .+ group/));
      await user.click(deactivate);
      expect(confirm).toHaveBeenLastCalledWith(`Deactivate alice@example.com in tenant ${tenant}?`);
      expect(groupDelete).not.toHaveBeenCalled();
      expect(userDelete).not.toHaveBeenCalled();
      confirm.mockReturnValue(true);
      await user.click(group);
      await waitFor(() => expect(groupDelete).toHaveBeenCalledTimes(1));
      expect(userDelete).not.toHaveBeenCalled();
      await user.click(deactivate);
      await waitFor(() => expect(errorToast).toHaveBeenCalled());
      expect(userDelete).toHaveBeenCalledTimes(1);
    } finally {
      confirm.mockRestore();
      errorToast.mockRestore();
    }
  });

  it("hides tenant deactivation from an invite-only user", async () => {
    stubPortalControls({ can_invite_members: true });
    renderInShell(<AiuditorOrgPage />);
    await screen.findByRole("button", { name: "Invite member" });
    await screen.findAllByText("alice@example.com");
    expect(screen.queryByRole("button", { name: "Deactivate tenant user" })).toBeNull();
  });

  it("hides invite when the session is not org admin", async () => {
    stubPortalControls({
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/aiuditor/org";
    renderInShell(<AiuditorOrgPage />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Org$/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Invite member/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Assign group/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Invite and assign need an org admin grant/i)
    ).toBeInTheDocument();
  });
});
