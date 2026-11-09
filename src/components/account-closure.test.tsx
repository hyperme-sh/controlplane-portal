import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountClosureLogout } from "./account-closure-logout";
import { AccountClosure } from "./account-closure";
import { getEdgeAuthSnapshot, setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { TENANT_STORAGE_KEY, TenantProvider } from "@/lib/tenant-context";

const mocks = vi.hoisted(() => ({
  subject: "", token: "native-token", status: "authenticated", signOut: vi.fn(), navigate: vi.fn(),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: mocks.status, data: mocks.status === "unauthenticated" ? null :
    { accountSubject: mocks.subject, accessToken: mocks.token } }),
  signOut: mocks.signOut,
}));
let sequence = 0;
function reply(subject = mocks.subject) {
  return new Response(JSON.stringify({ subject, state: "closing", requested_at: "2026-11-03T00:00:00Z",
    source: "self_service", closed_at: null, profile_deleted_at: null, financial_deleted_at: null, financial_hold: false }), { status: 202 });
}
function page() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["private-profile"], { email: "private@example.com" });
  const tree = () => <QueryClientProvider client={client}><TenantProvider><AccountClosureLogout><AccountClosure /></AccountClosureLogout></TenantProvider></QueryClientProvider>;
  const view = render(tree());
  return { client, ...view, update: () => view.rerender(tree()) };
}
async function confirm() {
  fireEvent.change(screen.getByLabelText("Type CLOSE MY ACCOUNT to confirm"), { target: { value: "CLOSE MY ACCOUNT" } });
  await userEvent.click(screen.getByRole("button", { name: "Close my account" }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "https://closure-owner.invalid");
  mocks.subject = "closure-browser-" + ++sequence;
  mocks.token = "native-token";
  mocks.status = "authenticated";
  mocks.signOut.mockReset().mockResolvedValue({});
  mocks.navigate.mockReset();
  vi.stubEnv("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED", "true");
  vi.stubGlobal("location", { assign: mocks.navigate });
  localStorage.setItem(TENANT_STORAGE_KEY, "00000000-0000-0000-0000-000000000001");
  setGatewayAuthSnapshot({ mode: "oidc", accessToken: "tenant-exchange", apiKey: null,
    tokenKind: "tenant_session", tenantId: "00000000-0000-0000-0000-000000000001" });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); localStorage.clear(); });

describe("account closure", () => {
  it("stays hidden by default", () => {
    vi.stubEnv("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED", "false");
    page();
    expect(screen.queryByText("Close account")).not.toBeInTheDocument();
  });
  it("requires the exact confirmation and sends only the native account credential", async () => {
    const fetch = vi.fn().mockResolvedValue(reply()); vi.stubGlobal("fetch", fetch);
    const view = page();
    const button = screen.getByRole("button", { name: "Close my account" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type CLOSE MY ACCOUNT to confirm"), { target: { value: "close my account" } });
    expect(button).toBeDisabled();
    await confirm();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
    const [url, request] = fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/me\/account-closure$/);
    expect(request.headers.Authorization).toBe("Bearer native-token");
    expect(request.headers["X-Tenant-ID"]).toBeUndefined();
    expect(request.body).toBe(JSON.stringify({ confirmation: "CLOSE MY ACCOUNT" }));
    expect(request.cache).toBe("no-store"); expect(request.redirect).toBe("error");
    expect(mocks.signOut).toHaveBeenCalledWith({ redirect: false });
    expect(view.client.getQueryData(["private-profile"])).toBeUndefined();
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBeNull();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();
  });
  it.each([401, 403, 409, 503, 500])("keeps account state when closure is not accepted (%i)", async status => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("private provider diagnostic", { status })));
    const view = page(); await confirm();
    await screen.findByRole("alert");
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(view.client.getQueryData(["private-profile"])).toBeDefined();
    expect(screen.queryByText("private provider diagnostic")).not.toBeInTheDocument();
  });
  it("does not sign out another account when an old response arrives", async () => {
    let resolve!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(done => { resolve = done; })));
    const view = page(); const original = mocks.subject;
    await confirm();
    mocks.subject = "different-account"; mocks.token = "different-native-token"; view.update();
    await act(async () => { resolve(reply(original)); });
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(view.client.getQueryData(["private-profile"])).toBeDefined();
    expect(screen.getByLabelText("Type CLOSE MY ACCOUNT to confirm")).toHaveValue("");
  });
  it("keeps confirmation bound to the same native subject across token refresh", async () => {
    let resolve!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(done => { resolve = done; })));
    const view = page(); await confirm();
    mocks.token = "refreshed-same-account"; view.update();
    await act(async () => { resolve(reply()); });
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledTimes(1));
  });
  it("continues native logout when Auth.js has already cleared its session", async () => {
    let finish!: () => void;
    mocks.signOut.mockImplementation(() => new Promise<void>(done => { finish = done; }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply()));
    const view = page(); await confirm();
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledTimes(1));
    mocks.status = "unauthenticated"; view.update();
    await act(async () => finish());
    expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak");
  });
  it("retries sign-out without issuing another destructive account action", async () => {
    mocks.signOut.mockRejectedValueOnce(new Error("offline"));
    const fetch = vi.fn().mockResolvedValue(reply()); vi.stubGlobal("fetch", fetch);
    page(); await confirm();
    await screen.findByRole("alert");
    expect(screen.getByText(/Account closure accepted/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Finish signing out" }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledTimes(1); expect(mocks.signOut).toHaveBeenCalledTimes(2);
  });
  it("rejects a malformed or different-account acceptance", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply("someone-else")));
    page(); await confirm(); await screen.findByRole("alert");
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
});


it("refuses a missing public owner before sending the native credential", async () => {
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_CPEDGE_URL", "");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const view = page();
  await confirm();
  await screen.findByRole("alert");
  expect(fetch).not.toHaveBeenCalled();
  expect(mocks.signOut).not.toHaveBeenCalled();
  expect(view.client.getQueryData(["private-profile"])).toBeDefined();
});
