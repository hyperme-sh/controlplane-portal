import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hypermeshFetch, PortalFetchError } from "@/lib/portal-fetch";
import { HostSetupConnect } from "./host-setup-connect";

const state = vi.hoisted(() => ({ enabled: true, status: "unauthenticated", configuredScope: false, tokenKind: "tenant_session", tenantId: "tenant", subject: "owner", replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: state.replace }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: state.tokenKind }) }));
vi.mock("@/components/configured-scope-sync", () => ({ useConfiguredScopeSelection: () => state.configuredScope, CurrentScopeSelector: () => <span>Host organization selector</span> }));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => state.enabled }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: state.tenantId }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: state.status, data: { accountSubject: state.subject } }) }));
vi.mock("@/lib/portal-fetch", async (original) => ({ ...await original<typeof import("@/lib/portal-fetch")>(), hypermeshFetch: vi.fn() }));

const request = "f9fbdc96-2530-464b-9117-5fa906cfc93c";
const verificationUrl = "https://auth.example/realms/controlplane/device";
let client: QueryClient;
function setup(requestId = request) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><HostSetupConnect requestId={requestId} verificationUrl={verificationUrl} /></QueryClientProvider>);
}
beforeEach(() => {
  state.configuredScope = false; state.status = "unauthenticated"; state.enabled = true; state.tokenKind = "tenant_session"; state.tenantId = "tenant"; state.subject = "owner";
  state.replace.mockReset(); vi.mocked(hypermeshFetch).mockReset();
  vi.mocked(hypermeshFetch).mockRejectedValue(new PortalFetchError("Not found", 404));
});
afterEach(() => { cleanup(); client?.clear(); vi.restoreAllMocks(); vi.useRealTimers(); });

it("waits for the exact owner request, opens configured sign-in, then continues without approving", async () => {
  const child = { opener: window, location: { replace: vi.fn() }, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(child as unknown as Window);
  setup();
  await waitFor(() => expect(hypermeshFetch).toHaveBeenCalled());
  await userEvent.click(screen.getByRole("button", { name: "Continue device sign-in" }));
  expect(window.open).toHaveBeenCalledWith(verificationUrl, "_blank");
  expect(screen.getByRole("status")).toHaveTextContent("Waiting for the installer");
  expect(state.replace).not.toHaveBeenCalled();
  vi.mocked(hypermeshFetch).mockResolvedValue({ request_id: request, state: "pending" });
  await act(async () => { await client.refetchQueries(); });
  await waitFor(() => expect(child.close).toHaveBeenCalled());
  expect(state.replace).toHaveBeenCalledWith(`/dashboard/hypermesh/host/approve/${request}`);
  expect(vi.mocked(hypermeshFetch).mock.calls.every(([path, options]) => path.endsWith(request) && !options)).toBe(true);
});

it("offers a safe new-tab fallback when popups are blocked", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  setup();
  await userEvent.click(screen.getByRole("button", { name: "Continue device sign-in" }));
  const fallback = screen.getByRole("link", { name: "Open device sign-in" });
  expect(fallback).toHaveAttribute("href", verificationUrl);
  expect(fallback).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByText(/backup approval link/)).toBeInTheDocument();
});

it("preserves this installation through portal enrollment without fetching before tenant authentication", () => {
  state.enabled = false;
  setup();
  expect(screen.getByRole("link", { name: "Continue host setup" })).toHaveAttribute("href",
    `/dashboard/hypermesh/enroll?as=host&next=${encodeURIComponent(`/dashboard/hypermesh/host/connect/${request}`)}`);
  expect(hypermeshFetch).not.toHaveBeenCalled();
});

it("keeps a signed-in owner on the installation page while they select an organization", () => {
  state.status = "authenticated";
  state.configuredScope = true;
  state.enabled = false;
  state.tokenKind = "none";
  setup();
  expect(screen.getByText(/select the host organization scope/)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Continue host setup" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open device sign-in" })).toHaveAttribute("href", verificationUrl);
  expect(hypermeshFetch).not.toHaveBeenCalled();
});

it("keeps the enrollment link for a signed-in owner without configured scope selection", () => {
  state.status = "authenticated";
  state.enabled = false;
  state.tokenKind = "none";
  setup();
  expect(screen.getByRole("link", { name: "Continue host setup" })).toBeInTheDocument();
  expect(hypermeshFetch).not.toHaveBeenCalled();
});

it("stops on denied access and shows the terminal recovery path", async () => {
  vi.mocked(hypermeshFetch).mockRejectedValue(new PortalFetchError("Denied", 403));
  setup();
  expect(await screen.findByRole("alert")).toHaveTextContent("same owner account and tenant");
  expect(state.replace).not.toHaveBeenCalled();
});

it("bounds not-yet-created or wrong-owner waiting", async () => {
  vi.useFakeTimers();
  setup();
  await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60_000 + 1); });
  expect(screen.getByRole("alert")).toHaveTextContent("timed out");
  expect(state.replace).not.toHaveBeenCalled();
});

it("never follows a different installation returned by a response", async () => {
  vi.mocked(hypermeshFetch).mockResolvedValue({ request_id: "other", state: "pending" });
  setup();
  await waitFor(() => expect(hypermeshFetch).toHaveBeenCalled());
  expect(state.replace).not.toHaveBeenCalled();
});


it("continues to review even if browser policy prevents closing the sign-in handle", async () => {
  vi.spyOn(window, "open").mockReturnValue({ close: () => { throw new DOMException("Detached", "SecurityError"); } } as unknown as Window);
  setup();
  await userEvent.click(screen.getByRole("button", { name: "Continue device sign-in" }));
  vi.mocked(hypermeshFetch).mockResolvedValue({ request_id: request, state: "pending" });
  await act(async () => { await client.refetchQueries(); });
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith(`/dashboard/hypermesh/host/approve/${request}`));
});
