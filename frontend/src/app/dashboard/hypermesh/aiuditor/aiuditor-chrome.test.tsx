import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AiuditorHome } from "@/app/dashboard/hypermesh/aiuditor/aiuditor-home";
import { AiuditorKeysPage } from "@/app/dashboard/hypermesh/aiuditor/keys/keys-page";
import { AiuditorReceiptsPage } from "@/app/dashboard/hypermesh/aiuditor/receipts/receipts-page";
import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { HypermeshPortal } from "@/app/dashboard/hypermesh/hypermesh-portal";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";

const nav = {
  pathname: "/dashboard/hypermesh/aiuditor",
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

describe("AIuditor portal chrome", () => {
  afterEach(() => {
    cleanup();
    localStorage.removeItem("hypermesh-ground");
    localStorage.removeItem("hypermesh-reader");
    localStorage.removeItem("hypermesh-last-role");
    nav.pathname = "/dashboard/hypermesh/aiuditor";
    nav.search = new URLSearchParams();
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
    renderInShell(<HypermeshPortal />);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: /^AIuditor$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Desk$/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^IR door$/i })).not.toBeInTheDocument();
  });

  it("labels grant, IR receipts, and IR keys on the AIuditor home", async () => {
    stubPortalControls({
      org_admin: true,
      can_mint_keys: true,
      can_see_leases: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/hypermesh/aiuditor";
    renderInShell(<AiuditorHome />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Open IR receipts/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^AIuditor$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^AIuditor door$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open IR receipts/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/aiuditor/receipts"
    );
    expect(screen.getByRole("link", { name: /Open IR keys/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/aiuditor/keys"
    );
    expect(screen.queryByText(/hyperme\.sh/i)).not.toBeInTheDocument();
  });

  it("exports IR receipts from the AIuditor receipts page", async () => {
    stubPortalControls({
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/hypermesh/aiuditor/receipts";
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
    nav.pathname = "/dashboard/hypermesh/aiuditor/keys";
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
});
