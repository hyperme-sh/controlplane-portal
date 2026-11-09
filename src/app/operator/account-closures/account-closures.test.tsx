import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountClosures } from "./account-closures";
import { AccountClosureNavigation } from "@/components/account-closure-navigation";

const state = vi.hoisted(() => ({ token: "", subject: "native-operator" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated",
  data: { accountSubject: state.subject, accessToken: state.token } }) }));
function token(roles = ["account:close"], audience = "spanopticon-account-closure") {
  return "header." + btoa(JSON.stringify({ aud: audience, realm_access: { roles } })) + ".signature";
}
function record(subject: string, hold = false) {
  return { subject, state: "closing", requested_at: "2026-11-03T00:00:00Z", source: "operator",
    closed_at: null, profile_deleted_at: null, financial_deleted_at: null, financial_hold: hold };
}
function response(subject: string, hold = false, status = 200) { return new Response(JSON.stringify(record(subject, hold)), { status }); }
async function lookup(subject = "exact-native-subject") {
  fireEvent.change(screen.getByLabelText("Native account subject"), { target: { value: subject } });
  await userEvent.click(screen.getByRole("button", { name: "Check closure status" }));
}
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "https://closure-owner.invalid"); state.token = token(); state.subject = "native-operator"; vi.stubEnv("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED", "true"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("keeps global closure navigation independent of network administration grants", () => {
  render(<AccountClosureNavigation />);
  expect(screen.getByRole("link", { name: "Account closures" })).toHaveAttribute("href", "/operator/account-closures");
});
it.each([{ roles: ["admin"] }, { roles: ["operator:console", "operator:support"] }, { roles: [] }])("does not grant closure controls from unrelated roles %j", ({ roles }) => {
  state.token = token(roles);
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  render(<><AccountClosures /><AccountClosureNavigation /></>);
  expect(screen.getByRole("alert")).toHaveTextContent("Explicit account-closure operator access is required");
  expect(screen.queryByRole("link", { name: "Account closures" })).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});
it("requires a dedicated audience even when a copied role is present", () => {
  state.token = token(["account:close"], "ordinary-api");
  render(<AccountClosures />);
  expect(screen.queryByLabelText("Native account subject")).not.toBeInTheDocument();
});
it("reads status for the exact subject without a tenant header or invented completion", async () => {
  const fetch = vi.fn().mockResolvedValue(response("subject:with/slash")); vi.stubGlobal("fetch", fetch);
  render(<AccountClosures />); await lookup("subject:with/slash");
  await screen.findByRole("heading", { name: "Closing account" });
  const [url, request] = fetch.mock.calls[0];
  expect(new URL(url).searchParams.get("subject")).toBe("subject:with/slash");
  expect(request.headers.Authorization).toBe("Bearer " + state.token);
  expect(request.headers["X-Tenant-ID"]).toBeUndefined();
  expect(screen.getByText("Profile data deleted").nextSibling).toHaveTextContent("Pending");
});
it("requires an exact second target confirmation before creating a closure", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(response("exact-native-subject", false, 202));
  vi.stubGlobal("fetch", fetch);
  render(<AccountClosures />); await lookup();
  const confirm = await screen.findByLabelText("Type the same account subject again to confirm closure");
  expect(screen.getByRole("button", { name: "Close selected account" })).toBeDisabled();
  fireEvent.change(confirm, { target: { value: "different-subject" } });
  expect(screen.getByRole("button", { name: "Close selected account" })).toBeDisabled();
  fireEvent.change(confirm, { target: { value: "exact-native-subject" } });
  await userEvent.click(screen.getByRole("button", { name: "Close selected account" }));
  await screen.findByRole("heading", { name: "Closing account" });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ subject: "exact-native-subject", confirmation: "CLOSE MY ACCOUNT" });
});
it("requires an explicit preservation reference and sends deliberate hold/release actions", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response("exact-native-subject"))
    .mockResolvedValueOnce(response("exact-native-subject", true))
    .mockResolvedValueOnce(response("exact-native-subject", false));
  vi.stubGlobal("fetch", fetch);
  render(<AccountClosures />); await lookup();
  const reference = await screen.findByLabelText("Preservation reference");
  expect(screen.getByRole("button", { name: "Apply preservation hold" })).toBeDisabled();
  fireEvent.change(reference, { target: { value: "case:123" } });
  await userEvent.click(screen.getByRole("button", { name: "Apply preservation hold" }));
  await screen.findByRole("button", { name: "Release preservation hold" });
  expect(screen.getByLabelText("Preservation reference")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Release preservation hold" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Preservation reference"), { target: { value: "case:123" } });
  await userEvent.click(screen.getByRole("button", { name: "Release preservation hold" }));
  await screen.findByRole("button", { name: "Apply preservation hold" });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ subject: "exact-native-subject", hold: true, reference: "case:123" });
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ subject: "exact-native-subject", hold: false, reference: "case:123" });
});
it("discards stale status and target confirmation on an account switch", async () => {
  let resolve!: (value: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(done => { resolve = done; })));
  const view = render(<AccountClosures />); await lookup();
  state.subject = "another-operator"; view.rerender(<AccountClosures />);
  await act(async () => resolve(response("exact-native-subject")));
  expect(screen.queryByRole("heading", { name: "Closing account" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Native account subject")).toHaveValue("");
});
it("does not display a different account returned by a failed or stale upstream", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response("another-account")));
  render(<AccountClosures />); await lookup();
  await screen.findByRole("alert");
  expect(screen.queryByRole("heading", { name: "Closing account" })).not.toBeInTheDocument();
});
it("keeps a hold in place when its release conflicts", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response("exact-native-subject", true))
    .mockResolvedValueOnce(new Response("private mismatch diagnostic", { status: 409 }));
  vi.stubGlobal("fetch", fetch);
  render(<AccountClosures />); await lookup();
  fireEvent.change(await screen.findByLabelText("Preservation reference"), { target: { value: "wrong-reference" } });
  await userEvent.click(screen.getByRole("button", { name: "Release preservation hold" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Release preservation hold" })).toBeInTheDocument();
  expect(screen.queryByText("private mismatch diagnostic")).not.toBeInTheDocument();
});

it("directs an operator's own closure through the account logout flow", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 })); vi.stubGlobal("fetch", fetch);
  render(<AccountClosures />); await lookup(state.subject);
  expect(await screen.findByRole("link", { name: "Close your own account from account settings" })).toHaveAttribute("href", "/dashboard/hypermesh/account");
  expect(screen.queryByRole("button", { name: "Close selected account" })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
});
