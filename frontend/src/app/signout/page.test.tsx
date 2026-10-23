import { render, screen, cleanup, waitFor } from "@testing-library/react";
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
}));
vi.mock("next-auth/react", () => ({ signOut: mocks.signOut, useSession: () => ({ data: mocks.accessToken ? { accessToken: mocks.accessToken } : null, status: mocks.sessionStatus }) }));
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
  mocks.tenantId = "tenant";
  mocks.sessionStatus = "authenticated";
  mocks.accessToken = "original";
  mocks.tokenKind = "tenant_session";
  mocks.tenantAccess = null;
  mocks.switching = false;
  mocks.switchError = null;
});
it("clears the portal session and account state before navigating to Keycloak logout", async () => {
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("location", { assign: mocks.navigate });
  render(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).toHaveBeenCalledWith("original");
  expect(mocks.end.mock.invocationCallOrder[0]).toBeLessThan(mocks.signOut.mock.invocationCallOrder[0]);
  expect(mocks.signOut).toHaveBeenCalledWith({ redirect: false });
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
  mocks.tenantId = window.localStorage.getItem("panopticon.current_tenant_id");
  view.rerender(<SignOutPage />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(mocks.end).toHaveBeenCalledWith("original", { tenant: mocks.tenantId, bearer: "tenant-token" });
  expect(mocks.end.mock.invocationCallOrder[0]).toBeLessThan(mocks.signOut.mock.invocationCallOrder[0]);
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
