import { act, render, screen, cleanup, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SignOutPage from "./page";
const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  clear: vi.fn(),
  select: vi.fn(),
  navigate: vi.fn(),
  end: vi.fn(),
  tenantId: "tenant" as string | null,
  sessionStatus: "authenticated",
  accessToken: "original" as string | null,
  tokenKind: "tenant_session",
  tenantAccess: null as string | null,
  switching: false,
  switchError: null as string | null,
  authError: null as "SignInRequired" | "RefreshUnavailable" | null,
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: mocks.sessionStatus === "authenticated"
      ? { accessToken: mocks.accessToken ?? undefined, authError: mocks.authError ?? undefined }
      : null,
    status: mocks.sessionStatus,
  }),
}));
vi.mock("@/lib/portal-signout", () => ({ endPortalSession: mocks.signOut }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ clear: mocks.clear }) }));
vi.mock("@/lib/tenant-context", async () => {
  const actual = await vi.importActual<typeof import("@/lib/tenant-context")>("@/lib/tenant-context");
  return { ...actual, useTenant: () => ({ tenantId: mocks.tenantId, setTenantId: mocks.select }) };
});
vi.mock("@/components/tenant-session-context", () => ({
  useTenantSession: () => ({ tokenKind: mocks.tokenKind, accessToken: mocks.tenantAccess, switching: mocks.switching, switchError: mocks.switchError }),
}));
vi.mock("@/lib/connect-access", () => ({ endConnectIssuerSession: mocks.end }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
  mocks.tenantId = "tenant";
  mocks.sessionStatus = "authenticated";
  mocks.accessToken = "original";
  mocks.tokenKind = "tenant_session";
  mocks.tenantAccess = null;
  mocks.switching = false;
  mocks.switchError = null;
  mocks.authError = null;
});
it("clears the portal session and account state before navigating to Keycloak logout", async () => {
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).toHaveBeenCalledWith("original");
  expect(mocks.end.mock.invocationCallOrder[0]).toBeLessThan(mocks.signOut.mock.invocationCallOrder[0]);
  expect(mocks.signOut).toHaveBeenCalledWith();
  expect(mocks.select).toHaveBeenCalledWith(null);
  expect(mocks.clear).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("You’re signed out")).not.toBeInTheDocument();
});
it("does not claim logout succeeded when the request fails", async () => {
  mocks.signOut.mockRejectedValue(new Error("offline"));
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not complete"));
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(screen.queryByText("You’re signed out")).not.toBeInTheDocument();
});

it("still ends the identity session when embedded session invalidation is unavailable", async () => {
  mocks.end.mockRejectedValueOnce(new Error("offline"));
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
});

it("waits for tenant-session exchange before fencing the issuer session", async () => {
  mocks.tokenKind = "none";
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  const view = render(<SignOutPage />);
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(mocks.end).not.toHaveBeenCalled();
  expect(mocks.signOut).not.toHaveBeenCalled();
  mocks.tokenKind = "tenant_session";
  mocks.tenantAccess = "tenant-token";
  mocks.tenantId = window.localStorage.getItem("spanopticon.current_tenant_id");
  view.rerender(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).toHaveBeenCalledWith("original", { tenant: mocks.tenantId, bearer: "tenant-token" });
  expect(mocks.end.mock.invocationCallOrder[0]).toBeLessThan(mocks.signOut.mock.invocationCallOrder[0]);
});

it("continues logout when the original credential is already gone", async () => {
  mocks.accessToken = null;
  mocks.authError = "SignInRequired";
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).not.toHaveBeenCalled();
  expect(mocks.signOut).toHaveBeenCalledWith();
});

it("clears an authenticated session that has no access token", async () => {
  mocks.accessToken = null;
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).not.toHaveBeenCalled();
  expect(mocks.signOut).toHaveBeenCalledWith();
});

it("completes local and provider signout if session loading stalls", async () => {
  vi.useFakeTimers();
  try {
    mocks.sessionStatus = "loading";
    mocks.signOut.mockResolvedValue({});
    vi.stubGlobal("location", { assign: mocks.navigate });
    render(<SignOutPage />);
    await act(() => vi.advanceTimersByTimeAsync(9_999));
    expect(mocks.signOut).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.end).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak");
  } finally {
    vi.useRealTimers();
  }
});

it("fences the issuer session when tenant exchange fails", async () => {
  mocks.tokenKind = "none";
  mocks.switchError = "switch-tenant: 503";
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).toHaveBeenCalledWith("original");
});

it.each([false,true])("configured sign-out does not require a new scope even with switching=%s", async (switching) => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED","true");
  localStorage.setItem("spanopticon.current_tenant_id","00000000-0000-0000-0000-000000000001");
  mocks.tenantId=localStorage.getItem("spanopticon.current_tenant_id");
  mocks.tokenKind="none";mocks.switching=switching;
  mocks.signOut.mockResolvedValue({});vi.stubGlobal("location",{assign:mocks.navigate});
  render(<SignOutPage />);
  await waitFor(()=>expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).toHaveBeenCalledWith("original");
  expect(mocks.signOut).toHaveBeenCalledWith();
});


it.each([false, true])("clears local state during a refresh outage even with switching=%s", async (switching) => {
  mocks.accessToken = null;
  mocks.authError = "RefreshUnavailable";
  mocks.tokenKind = "none";
  mocks.switching = switching;
  localStorage.setItem("spanopticon.current_tenant_id", "00000000-0000-0000-0000-000000000001");
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signed-out?provider=unavailable"));
  expect(mocks.end).not.toHaveBeenCalled();
  expect(mocks.signOut).toHaveBeenCalledTimes(1);
  expect(mocks.signOut).toHaveBeenCalledWith();
  expect(mocks.select).toHaveBeenCalledWith(null);
  expect(mocks.clear).toHaveBeenCalledTimes(1);
  expect(mocks.signOut.mock.invocationCallOrder[0]).toBeLessThan(mocks.clear.mock.invocationCallOrder[0]);
  expect(mocks.clear.mock.invocationCallOrder[0]).toBeLessThan(mocks.navigate.mock.invocationCallOrder[0]);
});

it("keeps the failure UI when local logout fails during a refresh outage", async () => {
  mocks.accessToken = null;
  mocks.authError = "RefreshUnavailable";
  mocks.signOut.mockRejectedValueOnce(new Error("local logout unavailable"));
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not complete"));
  expect(mocks.end).not.toHaveBeenCalled();
  expect(mocks.select).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it("does not clear local state or leave the page while cookie removal is pending", async () => {
  let finish!: () => void;
  mocks.signOut.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  mocks.end.mockResolvedValueOnce({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(finish).toBeTypeOf("function"));
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.select).not.toHaveBeenCalled();
  expect(mocks.navigate).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.select).toHaveBeenCalledWith(null);
  expect(mocks.clear.mock.invocationCallOrder[0]).toBeLessThan(mocks.navigate.mock.invocationCallOrder[0]);
});
