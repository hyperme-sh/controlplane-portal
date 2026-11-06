import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionRecovery } from "./session-recovery";
const mocks = vi.hoisted(() => ({ session: { data: null, status: "authenticated" } as { data: { authError?: string; accessToken?: string } | null; status: string },
  signIn: vi.fn(), update: vi.fn(), pathname: "/dashboard/hypermesh/host/approve/request" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ ...mocks.session, update: mocks.update }), signIn: mocks.signIn }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
beforeEach(() => {
  vi.useFakeTimers(); sessionStorage.clear(); mocks.signIn.mockReset().mockResolvedValue(undefined); mocks.update.mockReset().mockResolvedValue(null);
  mocks.pathname = "/dashboard/hypermesh/host/approve/request";
  window.history.replaceState({}, "", mocks.pathname + "?next=host#approval");
  mocks.session = { data: { authError: "SignInRequired" }, status: "authenticated" };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });
it("reflows expired sign-in and retains the complete approval destination across retry cooldown", async () => {
  const view = render(<SessionRecovery><p>Protected content</p></SessionRecovery>);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  expect(mocks.signIn).toHaveBeenCalledWith("keycloak", { redirectTo: mocks.pathname + "?next=host#approval" });
  view.unmount(); render(<SessionRecovery />);
  await act(() => vi.advanceTimersByTimeAsync(59_000));
  expect(mocks.signIn).toHaveBeenCalledTimes(1);
});
it("recovers a missing dashboard session but leaves public pages alone", async () => {
  mocks.session = { data: null, status: "unauthenticated" };
  const view = render(<SessionRecovery />);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(mocks.signIn).toHaveBeenCalledTimes(1);
  view.unmount(); mocks.signIn.mockClear(); mocks.pathname = "/login";
  render(<SessionRecovery />);
  await act(() => vi.advanceTimersByTimeAsync(120_000));
  expect(mocks.signIn).not.toHaveBeenCalled();
});
it("retries refresh outages without another login", async () => {
  mocks.session.data = { authError: "RefreshUnavailable" };
  render(<SessionRecovery />);
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(mocks.signIn).not.toHaveBeenCalled();
});
it("keeps a sign-in action available while a refresh outage has no access token", async () => {
  mocks.session.data = { authError: "RefreshUnavailable" };
  render(<SessionRecovery><p>Private</p></SessionRecovery>);
  expect(screen.queryByText("Private")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(mocks.signIn).toHaveBeenCalledWith("keycloak", { redirectTo: mocks.pathname + "?next=host#approval" });
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  expect(mocks.update).toHaveBeenCalledTimes(1);
});
it("restores protected content when a refresh outage recovers", async () => {
  mocks.session.data = { authError: "RefreshUnavailable" };
  const view = render(<SessionRecovery><p>Private</p></SessionRecovery>);
  mocks.update.mockImplementation(async () => {
    mocks.session = { data: { accessToken: "renewed" }, status: "authenticated" };
    return mocks.session.data;
  });
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  view.rerender(<SessionRecovery><p>Private</p></SessionRecovery>);
  expect(screen.getByText("Private")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
  expect(mocks.signIn).not.toHaveBeenCalled();
});
it("backs off failed sign-in requests", async () => {
  mocks.signIn.mockRejectedValue(new Error("offline"));
  render(<SessionRecovery />);
  await act(() => vi.advanceTimersByTimeAsync(59_000));
  expect(mocks.signIn).toHaveBeenCalledTimes(1);
});

it("bounds retries when browser storage is unavailable", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("unavailable"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("unavailable"); });
  render(<SessionRecovery />);
  await act(() => vi.advanceTimersByTimeAsync(59_000));
  expect(mocks.signIn).toHaveBeenCalledTimes(1);
});

it("keeps form state mounted while a valid session refresh is loading", () => {
  mocks.session.data = { authError: "RefreshUnavailable", accessToken: "usable" };
  const content = <SessionRecovery><input aria-label="Host name" defaultValue="" /></SessionRecovery>;
  const view = render(content);
  fireEvent.change(screen.getByLabelText("Host name"), { target: { value: "my-host" } });
  mocks.session.status = "loading";
  view.rerender(<SessionRecovery><input aria-label="Host name" defaultValue="" /></SessionRecovery>);
  expect(screen.getByLabelText("Host name")).toHaveValue("my-host");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
it("withholds protected content during initial loading without a token", () => {
  mocks.session = { data: null, status: "loading" };
  render(<SessionRecovery><p>Private content</p></SessionRecovery>);
  expect(screen.queryByText("Private content")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
});

it("renews a rejected API credential when refresh replaces the token", async () => {
  mocks.session.data = { accessToken: "rejected-token" };
  mocks.update.mockImplementation(async () => {
    mocks.session = { data: { accessToken: "renewed-token" }, status: "authenticated" };
    return mocks.session.data;
  });
  const view = render(<SessionRecovery><p>Approval</p></SessionRecovery>);
  act(() => window.dispatchEvent(new Event("portal:reauthenticate")));
  await act(() => vi.advanceTimersByTimeAsync(1));
  view.rerender(<SessionRecovery><p>Approval</p></SessionRecovery>);
  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(mocks.signIn).not.toHaveBeenCalled();
  expect(screen.getByText("Approval")).toBeInTheDocument();
});

it("returns to login when an API 401 survives refresh", async () => {
  mocks.session.data = { accessToken: "rejected-token" };
  render(<SessionRecovery><p>Approval</p></SessionRecovery>);
  await act(async () => { window.dispatchEvent(new Event("portal:reauthenticate")); });
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(mocks.signIn).toHaveBeenCalledWith("keycloak", { redirectTo: mocks.pathname + "?next=host#approval" });
  expect(screen.queryByText("Approval")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
});

it("reflows expired operator login and preserves benchmark destination", async () => {
  mocks.pathname = "/operator/benchmarks";
  window.history.replaceState({}, "", mocks.pathname + "?run=review");
  render(<SessionRecovery><p>Private benchmarks</p></SessionRecovery>);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(screen.queryByText("Private benchmarks")).not.toBeInTheDocument();
  expect(mocks.signIn).toHaveBeenCalledWith("keycloak", { redirectTo: "/operator/benchmarks?run=review" });
});
