import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { HostHome } from "@/app/dashboard/hypermesh/host/host-home";
import { HostNodePage } from "@/app/dashboard/hypermesh/host/node/node-page";
import { HypermeshPortal } from "@/app/dashboard/hypermesh/hypermesh-portal";
import {
  EMPTY_PATH_B_RUNS_COPY,
  NOT_SOAKED_COPY,
  PATH_B_HOST_HOLD_COPY,
} from "@/app/dashboard/hypermesh/path-b";
import { PerformancePage } from "@/app/dashboard/hypermesh/performance/performance-page";
import { PathBRunDetailPage } from "@/app/dashboard/hypermesh/performance/runs/[runId]/run-detail-page";
import { RenterCatalogPage } from "@/app/dashboard/hypermesh/renter/catalog/catalog-page";
import { RenterCheckoutPage } from "@/app/dashboard/hypermesh/renter/checkout/checkout-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";

const FYBER_AGX = "a6400000-0640-4000-8000-000000000001";
const RUN_ID = "c0ffeeee-0000-4000-8000-000000000001";

const HOST_SESSION = {
  groups: ["host"],
  can_see_host_status: true,
  can_see_leases: true,
};

const RENTER_SESSION = {
  groups: ["renter"],
  can_checkout: true,
  can_see_leases: true,
  can_mint_keys: true,
};

const ADMIN_SESSION = {
  org_admin: true,
  groups: ["renter", "host", "admin"],
  can_checkout: true,
  can_see_host_status: true,
  can_see_leases: true,
};

const NULL_RUN = {
  run_id: RUN_ID,
  device_id: FYBER_AGX,
  class_id: "agx-large",
  suite_id: "thin-v1",
  status: "passed",
  path_b_state: "green",
  created_at: "2020-01-02T00:00:00Z",
  completed_at: "2020-01-02T01:00:00Z",
  tokens_per_sec: null,
  power_w: null,
  thermal_c: null,
};

const nav = {
  pathname: "/dashboard/hypermesh/performance",
  search: new URLSearchParams(),
  runId: RUN_ID,
};

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => ({
    catalogId: "certified-demo",
    id: "1ea5e000-0000-4000-8000-000000000001",
    runId: nav.runId,
  }),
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

function renderInShell(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <DashboardShell><HypermeshAppShell>{ui}</HypermeshAppShell></DashboardShell>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

function stubDeviceRuns(runs: typeof NULL_RUN[]) {
  server.use(
    http.get(`${GW_BASE}/api/v1/hypermesh/devices/:id/path-b/runs`, ({ params }) => {
      const id = String(params.id);
      if (id !== FYBER_AGX) {
        return HttpResponse.json({
          device_id: id,
          class_id: "agx-large",
          path_b_state: "never-run",
          last_path_b_at: null,
          runs: [],
        });
      }
      return HttpResponse.json({
        device_id: FYBER_AGX,
        class_id: "agx-large",
        path_b_state: "green",
        last_path_b_at: "2020-01-02T00:00:00Z",
        runs,
      });
    }),
    http.get(`${GW_BASE}/api/v1/hypermesh/path-b/runs/:run_id`, ({ params }) => {
      const run = runs.find((row) => row.run_id === String(params.run_id));
      if (!run) {
        return HttpResponse.json({ detail: "Path B run not found" }, { status: 404 });
      }
      return HttpResponse.json(run);
    })
  );
}

function trackForbiddenPathBCalls() {
  let summary = 0;
  let compare = 0;
  server.use(
    http.get(`${GW_BASE}/api/v1/hypermesh/classes/:classId/path-b/summary`, () => {
      summary += 1;
      return HttpResponse.json({ detail: "not built" }, { status: 404 });
    }),
    http.get(`${GW_BASE}/api/v1/hypermesh/path-b/compare`, () => {
      compare += 1;
      return HttpResponse.json({ detail: "not built" }, { status: 404 });
    })
  );
  return {
    counts: () => ({ summary, compare }),
  };
}

function assertNoUserFacingPathB(container: HTMLElement) {
  expect(container.textContent ?? "").not.toMatch(/Path B/);
  expect(screen.queryByText(/Path B/)).not.toBeInTheDocument();
}

function assertNoCharts(container: HTMLElement) {
  expect(container.querySelector("canvas")).toBeNull();
  expect(container.querySelector("[data-chart]")).toBeNull();
  expect(container.querySelector(".recharts-wrapper")).toBeNull();
  expect(container.querySelector("svg.recharts-surface")).toBeNull();
  expect(screen.queryByRole("img", { name: /chart|graph/i })).not.toBeInTheDocument();
}

function assertNoOpsDumps() {
  expect(screen.queryByText(/llama-bench/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/tegrastats/i)).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /llama-bench/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /tegrastats/i })).not.toBeInTheDocument();
  expect(screen.queryByText(/image_hash/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/artifact_hash/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/ttft/i)).not.toBeInTheDocument();
}

describe("Host certification / AGX bench T1 UI", () => {
  afterEach(() => {
    cleanup();
    localStorage.removeItem("hypermesh-ground");
    localStorage.removeItem("hypermesh-reader");
    localStorage.removeItem("hypermesh-last-role");
    nav.pathname = "/dashboard/hypermesh/performance";
    nav.search = new URLSearchParams();
    nav.runId = RUN_ID;
  });

  it("shows an empty AGX bench runs table when the host is green with no job", async () => {
    stubPortalControls(HOST_SESSION);
    const forbidden = trackForbiddenPathBCalls();
    nav.pathname = "/dashboard/hypermesh/performance";
    const { container } = renderInShell(<PerformancePage />);
    await waitFor(() => {
      expect(screen.getByText(EMPTY_PATH_B_RUNS_COPY)).toBeInTheDocument();
    });
    const table = screen.getByRole("table", { name: /AGX bench runs/i });
    expect(within(table).getByText(EMPTY_PATH_B_RUNS_COPY)).toBeInTheDocument();
    expect(screen.getByText(FYBER_AGX)).toBeInTheDocument();
    expect(within(table).queryAllByRole("row")).toHaveLength(2);
    expect(screen.queryByText(NOT_SOAKED_COPY)).not.toBeInTheDocument();
    expect(screen.getByText("Host certification")).toBeInTheDocument();
    expect(screen.getByText(/AGX bench runs for the selected host/i)).toBeInTheDocument();
    expect(screen.getAllByText(/agx-large/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/FYBER-AGX-01/).length).toBeGreaterThan(0);
    expect(screen.getByText("green")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    assertNoUserFacingPathB(container);
    assertNoCharts(container);
    assertNoOpsDumps();
    expect(forbidden.counts()).toEqual({ summary: 0, compare: 0 });
  });

  it("renders null measurements as not soaked on the host console table", async () => {
    stubPortalControls(HOST_SESSION);
    stubDeviceRuns([NULL_RUN]);
    const forbidden = trackForbiddenPathBCalls();
    nav.pathname = "/dashboard/hypermesh/host/node";
    const { container } = renderInShell(<HostNodePage />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /AGX bench history/i })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText(RUN_ID)).toBeInTheDocument();
    });
    const table = screen.getByRole("table", { name: /AGX bench runs/i });
    expect(within(table).getAllByText(NOT_SOAKED_COPY)).toHaveLength(3);
    expect(within(table).queryByText("0")).not.toBeInTheDocument();
    expect(within(table).getByText(RUN_ID)).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: RUN_ID })).toHaveAttribute(
      "href",
      `/dashboard/hypermesh/performance/runs/${RUN_ID}`
    );
    expect(screen.queryByText(/tok\/s/i)).not.toBeInTheDocument();
    expect(screen.getByText("Certification: certified")).toBeInTheDocument();
    assertNoUserFacingPathB(container);
    assertNoCharts(container);
    assertNoOpsDumps();
    expect(forbidden.counts()).toEqual({ summary: 0, compare: 0 });
  });

  it("binds only returned AGX bench run fields on the detail screen", async () => {
    stubPortalControls(HOST_SESSION);
    stubDeviceRuns([NULL_RUN]);
    const forbidden = trackForbiddenPathBCalls();
    nav.pathname = `/dashboard/hypermesh/performance/runs/${RUN_ID}`;
    const { container } = renderInShell(<PathBRunDetailPage runId={RUN_ID} />);
    await waitFor(() => {
      expect(screen.getByText(RUN_ID)).toBeInTheDocument();
    });
    expect(screen.getByText(FYBER_AGX)).toBeInTheDocument();
    expect(screen.getByText("agx-large")).toBeInTheDocument();
    expect(screen.getByText("thin-v1")).toBeInTheDocument();
    expect(screen.getByText("passed")).toBeInTheDocument();
    expect(screen.getByText("green")).toBeInTheDocument();
    expect(screen.getByText("2020-01-02T00:00:00Z")).toBeInTheDocument();
    expect(screen.getByText("2020-01-02T01:00:00Z")).toBeInTheDocument();
    expect(screen.getAllByText(NOT_SOAKED_COPY)).toHaveLength(3);
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to performance/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/performance"
    );
    assertNoUserFacingPathB(container);
    assertNoCharts(container);
    assertNoOpsDumps();
    expect(forbidden.counts()).toEqual({ summary: 0, compare: 0 });
  });

  it("lets a host open performance from the desk and host home without exposing tables to admin", async () => {
    stubPortalControls(HOST_SESSION);
    nav.pathname = "/dashboard/hypermesh";
    renderInShell(<HypermeshPortal />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Open performance/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /^Performance$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/performance"
    );
    cleanup();
    stubPortalControls(HOST_SESSION);
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Host certification$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Open performance/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/performance"
    );
    expect(screen.queryByText(/Path B/)).not.toBeInTheDocument();
    expect(screen.queryByText(NOT_SOAKED_COPY)).not.toBeInTheDocument();
    cleanup();
    stubPortalControls(ADMIN_SESSION);
    nav.pathname = "/dashboard/hypermesh/performance";
    renderInShell(<PerformancePage />);
    await waitFor(() => {
      expect(screen.getByText(PATH_B_HOST_HOLD_COPY)).toBeInTheDocument();
    });
    expect(screen.queryByRole("table", { name: /AGX bench runs/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Host$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Performance$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Path B/)).not.toBeInTheDocument();
  });

  it("keeps renter catalog and checkout free of raw AGX bench run dumps", async () => {
    stubPortalControls(RENTER_SESSION);
    nav.pathname = "/dashboard/hypermesh/renter/catalog";
    renderInShell(<RenterCatalogPage />);
    await waitFor(() => {
      expect(screen.getByText("Certified demo")).toBeInTheDocument();
    });
    expect(screen.getAllByText("Certified").length).toBeGreaterThan(0);
    expect(screen.queryByRole("table", { name: /AGX bench runs/i })).not.toBeInTheDocument();
    expect(screen.queryByText(RUN_ID)).not.toBeInTheDocument();
    expect(screen.queryByText(/tokens_per_sec/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Path B/)).not.toBeInTheDocument();
    expect(screen.queryByText(/llama-bench/i)).not.toBeInTheDocument();
    cleanup();
    stubPortalControls(RENTER_SESSION);
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Checkout$/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("table", { name: /AGX bench runs/i })).not.toBeInTheDocument();
    expect(screen.queryByText(NOT_SOAKED_COPY)).not.toBeInTheDocument();
    expect(screen.queryByText(/Path B/)).not.toBeInTheDocument();
  });

  it("does not fetch summary or compare when switching hosts on the performance desk", async () => {
    const user = userEvent.setup();
    stubPortalControls(HOST_SESSION);
    const forbidden = trackForbiddenPathBCalls();
    nav.pathname = "/dashboard/hypermesh/performance";
    renderInShell(<PerformancePage />);
    await waitFor(() => {
      expect(screen.getByLabelText("Host device")).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText("Host device"), FYBER_AGX);
    await user.selectOptions(
      screen.getByLabelText("Host device"),
      "a6400000-0640-4000-8000-000000000002"
    );
    await waitFor(() => {
      expect(screen.getByText("never-run")).toBeInTheDocument();
    });
    expect(forbidden.counts()).toEqual({ summary: 0, compare: 0 });
    expect(screen.queryByText(/Path B/)).not.toBeInTheDocument();
  });
});
