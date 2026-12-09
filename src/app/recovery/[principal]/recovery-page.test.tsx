import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NetworkRecoveryPage } from "./recovery-page";

const mocks = vi.hoisted(() => ({admin:false, signedIn:false, expired:false, login:vi.fn(), read:vi.fn(), cancel:vi.fn(), authority:vi.fn()}));
vi.mock("next-auth/react", () => ({signIn: mocks.login, useSession: () => mocks.expired
  ? {data:{authError:"SignInRequired", accountSubject:"admin"},status:"authenticated"} : mocks.signedIn
  ? {data:{accountSubject:"admin",accessToken:"access"},status:"authenticated"}
  : {data:null,status:"unauthenticated"}}));
vi.mock("@/components/configured-scope-sync", () => ({useNetworkAdministrationAvailable:
  (principal:string) => mocks.admin && principal === "example.network"}));
vi.mock("@/lib/network-recovery", () => ({readNetworkNotice:mocks.read,cancelRecovery:mocks.cancel,currentRecoveryAdmin:mocks.authority}));
const pending = {principal:"example.network",genesis:{sig:"public-signature"},entries:[],founderKey:"public-founder",
  recovery:{status:"pending",recordedAt:100,endsAt:259300}};
function show() {
  render(<QueryClientProvider client={new QueryClient()}><NetworkRecoveryPage principal="example.network" /></QueryClientProvider>);
}
afterEach(() => {cleanup(); mocks.admin=false; mocks.signedIn=false; mocks.expired=false; vi.resetAllMocks();});

it("publishes the wait and signed records to a visitor", async () => {
  mocks.read.mockResolvedValue(pending);
  show();
  expect(await screen.findByText("Recovery pending")).toBeInTheDocument();
  expect(screen.getByText("1970-01-04 00:01:40 UTC")).toBeInTheDocument();
  expect(screen.getByText(/public-signature/)).toBeInTheDocument();
  expect(screen.queryByRole("button",{name:"Cancel recovery"})).toBeNull();
});
it("submits as the current admin then reads the admitted outcome", async () => {
  mocks.signedIn = mocks.admin = true;
  mocks.read.mockResolvedValueOnce(pending).mockResolvedValue({...pending,recovery:{...pending.recovery,status:"cancelled"}});
  show();
  fireEvent.click(await screen.findByRole("button",{name:"Cancel recovery"}));
  await waitFor(() => expect(mocks.cancel).toHaveBeenCalledWith(pending,"admin","access"));
  expect(await screen.findByText("Recovery cancelled")).toBeInTheDocument();
});
it.each(["effective","frozen"])("reports the authoritative %s state", async status => {
  mocks.signedIn = true;
  mocks.read.mockResolvedValue({...pending,recovery:{...pending.recovery,status}});
  show();
  expect(await screen.findByText(new RegExp(status))).toBeInTheDocument();
  expect(screen.queryByRole("button",{name:"Cancel recovery"})).toBeNull();
});

it("discovers a current admin of this network with another tenant selected", async () => {
  mocks.signedIn = true;
  mocks.read.mockResolvedValue(pending);
  mocks.authority.mockResolvedValue(true);
  show();
  expect(await screen.findByRole("button", {name:"Cancel recovery"})).toBeInTheDocument();
  expect(mocks.authority).toHaveBeenCalledWith("example.network", "admin", "access", expect.any(AbortSignal));
});

it.each([false, true])("returns to the same notice after sign-in (expired=%s)", async expired => {
  mocks.expired = expired;
  mocks.read.mockResolvedValue(pending);
  show();
  fireEvent.click(await screen.findByRole("button", {name:"Sign in as a network admin"}));
  await waitFor(() => expect(mocks.login).toHaveBeenCalledWith("keycloak",
    {redirectTo:"/recovery/example.network"}, {prompt:"login"}));
  expect(mocks.authority).not.toHaveBeenCalled();
});
