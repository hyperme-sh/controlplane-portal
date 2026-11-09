import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CurrentScopeSelector } from "./configured-scope-sync";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { AppProviders } from "./app-providers";
import HypermeshAccountPage from "@/app/dashboard/hypermesh/account/page";

const state = vi.hoisted(() => ({
  subject: "", status: "authenticated", signOut: vi.fn(), signIn: vi.fn(), navigate: vi.fn(), update: vi.fn(),
}));
vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({ status: state.status, update: state.update,
    data: state.status === "unauthenticated" ? null : {
      accountSubject: state.subject, accessToken: "native-" + state.subject, user: { name: "Native account" },
    } }),
  signOut: state.signOut, signIn: state.signIn,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/hypermesh/account" }));
vi.mock("./theme-provider", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("sonner", () => ({ Toaster: () => null }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: { groups: [], can_checkout: false } }) }));
let sequence = 0;
let client: QueryClient;
function Probe() { client = useQueryClient(); return null; }
function tree() { return <AppProviders><Probe /><CurrentScopeSelector /><HypermeshAccountPage /></AppProviders>; }
function accepted(subject: string) {
  return new Response(JSON.stringify({ subject, state: "closing", requested_at: "2026-11-03T00:00:00Z",
    source: "self_service", closed_at: null, profile_deleted_at: null, financial_deleted_at: null, financial_hold: false }), { status: 202 });
}
function fetchHandler(closure: () => Response | Promise<Response>) {
  return vi.fn((url: string) => url.endsWith("/api/v1/me/account-closure") ? closure() :
    Promise.resolve(new Response(JSON.stringify({ access_token: "tenant-exchange", expires_in: 300 }))));
}
function confirm() {
  fireEvent.change(screen.getByLabelText("Type CLOSE MY ACCOUNT to confirm"), { target: { value: "CLOSE MY ACCOUNT" } });
  fireEvent.click(screen.getByRole("button", { name: "Close my account" }));
}
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "https://closure-owner.invalid");
  state.subject = "provider-closure-" + ++sequence; state.status = "authenticated";
  state.signOut.mockReset().mockResolvedValue({}); state.signIn.mockReset().mockResolvedValue({});
  state.update.mockReset().mockResolvedValue({}); state.navigate.mockReset();
  vi.stubEnv("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED", "true");
  vi.stubGlobal("location", { assign: state.navigate });
});
afterEach(() => { cleanup(); client?.clear(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); localStorage.clear(); });

it("finishes native logout above real SessionRecovery and the account page's missing-session gate", async () => {
  let finish!: () => void;
  state.signOut.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetchHandler(() => accepted(state.subject)));
  const view = render(tree());
  client.setQueryData(["private-profile"], { contact: "private" });
  confirm();
  await waitFor(() => expect(state.signOut).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("heading", { name: "Your account" })).not.toBeInTheDocument();
  state.status = "unauthenticated"; view.rerender(tree());
  expect(screen.getByText(/Account closure accepted/)).toBeInTheDocument();
  expect(screen.queryByText("Reconnecting your account…")).not.toBeInTheDocument();
  await act(async () => finish());
  expect(state.navigate).toHaveBeenCalledWith("/signout/keycloak");
  expect(state.signIn).not.toHaveBeenCalled();
  expect(client.getQueryData(["private-profile"])).toBeUndefined();
});

it("also preserves an in-flight closure request when account/session children disappear", async () => {
  let respond!: (response: Response) => void;
  const original = state.subject;
  vi.stubGlobal("fetch", fetchHandler(() => new Promise<Response>(resolve => { respond = resolve; })));
  const view = render(tree()); confirm();
  await waitFor(() => expect(respond).toBeDefined());
  state.status = "unauthenticated"; view.rerender(tree());
  expect(screen.getByText("Submitting your account closure…")).toBeInTheDocument();
  expect(screen.queryByText("Reconnecting your account…")).not.toBeInTheDocument();
  await act(async () => respond(accepted(original)));
  await waitFor(() => expect(state.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  expect(state.signIn).not.toHaveBeenCalled();
});

it("does not log out a replacement account through the production provider tree", async () => {
  let respond!: (response: Response) => void;
  const original = state.subject;
  vi.stubGlobal("fetch", fetchHandler(() => new Promise<Response>(resolve => { respond = resolve; })));
  const view = render(tree()); confirm();
  await waitFor(() => expect(respond).toBeDefined());
  state.subject = "replacement-provider-account"; view.rerender(tree());
  client.setQueryData(["replacement-private-profile"], { contact: "replacement-private" });
  await act(async () => respond(accepted(original)));
  expect(state.signOut).not.toHaveBeenCalled(); expect(state.navigate).not.toHaveBeenCalled();
  expect(client.getQueryData(["replacement-private-profile"])).toBeDefined();
  expect(screen.getByLabelText("Type CLOSE MY ACCOUNT to confirm")).toHaveValue("");
});


it("does not restore a late scoped credential after accepted global closure", async () => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
  const tenant = "00000000-0000-0000-0000-000000000001";
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", tenant);
  const organization = "00000000-0000-0000-0000-000000000011";
  let exchanged!: (response: Response) => void;
  const fetch = vi.fn((url: string) => {
    if (url.includes("/authority/contexts")) return Promise.resolve(Response.json({ tenants: [{ id: tenant, name: "Isolated tenant", network_id: "isolated-network", network_admin: false }] }));
    if (url.includes("/organizations")) return Promise.resolve(Response.json({ items: [{ id: organization, tenant_id: tenant, legal_name: "Isolated org" }], total: 1 }));
    if (url.endsWith("/auth/scoped-session")) return new Promise<Response>(resolve => { exchanged = resolve; });
    if (url.endsWith("/me/account-closure")) return Promise.resolve(accepted(state.subject));
    return Promise.reject(new Error("Unexpected fixture request"));
  });
  vi.stubGlobal("fetch", fetch);
  render(tree());
  await screen.findByRole("option", { name: "Isolated org" });
  fireEvent.change(screen.getByRole("combobox", { name: "Current scope" }), { target: { value: organization } });
  await waitFor(() => expect(exchanged).toBeDefined());
  client.setQueryData(["private-profile"], { contact: "isolated" });
  confirm();
  await waitFor(() => expect(state.navigate).toHaveBeenCalledWith("/signout/keycloak"));
  await act(async () => exchanged(Response.json({ access_token: "late-scoped-token", expires_in: 300 })));
  expect(getEdgeAuthSnapshot().accessToken).toBeNull();
  expect(client.getQueryData(["private-profile"])).toBeUndefined();
  expect(state.signOut).toHaveBeenCalledTimes(1);
});

it("retains the selected scope and cached account state when closure is rejected", async () => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
  const tenant = "00000000-0000-0000-0000-000000000001";
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", tenant);
  const organization = "00000000-0000-0000-0000-000000000011";
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    if (url.includes("/authority/contexts")) return Promise.resolve(Response.json({ tenants: [{ id: tenant, name: "Isolated tenant", network_id: "isolated-network", network_admin: false }] }));
    if (url.includes("/organizations")) return Promise.resolve(Response.json({ items: [{ id: organization, tenant_id: tenant, legal_name: "Isolated org" }], total: 1 }));
    if (url.endsWith("/auth/scoped-session")) return Promise.resolve(Response.json({ access_token: "scoped-ready", expires_in: 300 }));
    if (url.endsWith("/me/account-closure")) return Promise.resolve(new Response(null, { status: 503 }));
    return Promise.reject(new Error("Unexpected fixture request"));
  }));
  render(tree());
  await screen.findByRole("option", { name: "Isolated org" });
  fireEvent.change(screen.getByRole("combobox", { name: "Current scope" }), { target: { value: organization } });
  await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe("scoped-ready"));
  client.setQueryData(["private-profile"], { contact: "preserved" });
  confirm();
  await screen.findByRole("alert");
  expect(screen.getByRole("combobox", { name: "Current scope" })).toHaveValue(organization);
  expect(client.getQueryData(["private-profile"])).toEqual({ contact: "preserved" });
  expect(getEdgeAuthSnapshot().accessToken).toBe("scoped-ready");
  expect(state.signOut).not.toHaveBeenCalled();
  expect(state.navigate).not.toHaveBeenCalled();
});
