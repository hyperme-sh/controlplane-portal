import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrivateModelsPage } from "./models-page";

const state = vi.hoisted(() => ({ allowed: false, enabled: true, events: [] as string[], requestIds: [] as string[], sealedRetry: false, resuming: false, hashReads: 0, validationIds: [] as string[], loseValidationReply: false, loseCreateReply: false, leaseStatus: "offered", expiredFirst: false, loseAttachReply: false, rejectAttach: false, failClose: false, tenant: "tenant", loseOfferReply: false, offerIds: [] as string[], leaseReadError: 0 }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: state.tenant }) }));
vi.mock("@/hooks/use-account-me", () => ({ useAccountMe: () => { throw new Error("Model checkout must not load a tenant profile"); } }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: {} }) }));
vi.mock("@/app/dashboard/hypermesh/role", () => ({ canStartRenterCheckout: () => state.enabled }));
vi.mock("@/lib/edge-openapi", () => ({ getEdgeAuthSnapshot: () => ({}) }));
vi.mock("@/lib/tenant-session", () => ({ checkoutMayStart: () => true }));
vi.mock("@/hooks/use-hypermesh", () => ({
  useHypermeshRenterHosts: () => ({ data: [{ device_id: "host", public_label: "Selected host", class_id: "agx", online: true, sell_state: "selling" }] }),
  useCreateHypermeshLease: () => ({ mutateAsync: async (body: { request_id: string; renter_user_id?: never }) => { expect(body).not.toHaveProperty("renter_user_id"); state.offerIds.push(body.request_id); state.events.push("offer"); if (state.loseOfferReply) { state.loseOfferReply = false; throw new Error("Lost offer response"); } return { id: "lease" }; } }),
}));
vi.mock("@/app/dashboard/hypermesh/components/renter-panels", () => ({ LeaseAccountingEntry: () => <p>Lease accounting ready</p> }));
vi.mock("@/lib/portal-fetch", () => ({ portalFetchStatus: (error: { status?: number }) => error?.status, hypermeshFetch: async (path: string, init?: RequestInit) => {
  if (init?.method === "POST") {
    if (path === "/api/v1/hypermesh/private-models") {
      const body = JSON.parse(String(init.body)); state.requestIds.push(body.request_id);
      if (state.loseCreateReply) { state.loseCreateReply = false; throw new Error("Lost create response"); }
      if (state.expiredFirst) { state.expiredFirst = false; return { revision_id: "old", state: "expired", files: body.files }; }
      return { revision_id: "revision", state: state.sealedRetry ? "sealed" : "uploading", files: body.files };
    }
    if (path.endsWith("/validations")) {
      const body = JSON.parse(String(init.body)); state.validationIds.push(body.request_id);
      if (state.loseValidationReply) { state.loseValidationReply = false; throw new Error("Lost validation response"); }
      return {};
    }
    if (path.endsWith("/close")) { state.events.push("close"); if (state.failClose) throw new Error("Withdrawal unavailable"); return {}; }
    if (state.rejectAttach) { state.events.push("attach"); throw Object.assign(new Error("Host no longer ready"), { status: 409 }); }
    if (state.loseAttachReply) { state.loseAttachReply = false; state.events.push("attach"); throw new Error("Lost attach response"); }
    state.events.push("attach"); return {};
  }
  if (path.startsWith("/api/v1/hypermesh/leases/") && state.leaseReadError) throw Object.assign(new Error("Lease missing"), { status: state.leaseReadError });
  if (path.startsWith("/api/v1/hypermesh/leases/")) return { id: path.split("/").pop(), status: state.leaseStatus };
  if (path.endsWith("runtime-profiles")) return [{ id: "reviewed-profile", class_id: "agx", architectures: ["llama"], configuration: { context_tokens: 4096 } }];
  if (path.includes("/placement-hosts?")) return [{ device_id: "host", public_label: "Selected host", class_id: "agx", online: true, sell_state: "selling" }];
  if (path.endsWith("validations")) return [{ validation_id: "scope", profile_id: "reviewed", state: "reported", target: { class_id: "agx" }, admission: { status: state.allowed ? "allowed" : "hold" } }];
  return [{ revision_id: "revision", name: state.resuming ? "Custom name" : "Private model", license: "Custom license", state: state.resuming ? "uploading" : "sealed", scan_status: "clean", files: state.resuming ? [{name: "model.gguf", size_bytes: 4, sha256: "a".repeat(64)}] : [], inspection: { status: "detected", architecture: "llama", context_length: 4096 } }, { revision_id: "other", name: "Small model", state: "sealed", scan_status: "clean", files: [], inspection: { status: "detected", architecture: "llama", context_length: 1024 } }];
} }));

vi.mock("@/lib/private-model-upload", () => ({ hashModel: async () => { state.hashReads++; return "a".repeat(64); }, uploadModel: async () => {} }));
let client: QueryClient;
beforeEach(() => { state.allowed = false; state.enabled = true; state.events = []; state.requestIds = []; state.sealedRetry = false; state.resuming = false; state.hashReads = 0; state.validationIds = []; state.loseValidationReply = false; state.loseCreateReply = false; state.leaseStatus = "offered"; state.expiredFirst = false; state.loseAttachReply = false; state.rejectAttach = false; state.failClose = false; state.tenant = "tenant"; state.loseOfferReply = false; state.offerIds = []; state.leaseReadError = 0; sessionStorage.clear(); client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); });
afterEach(() => { cleanup(); client.clear(); });
const show = () => render(<QueryClientProvider client={client}><PrivateModelsPage /></QueryClientProvider>);

it("requires renter authorization before displaying private model controls", () => {
  state.enabled = false; show();
  expect(screen.getByText(/Sign in with an active renter grant/)).toBeInTheDocument();
  expect(screen.queryByText("Upload or resume")).not.toBeInTheDocument();
});
it("a human hold cannot expose checkout or a selectable host", async () => {
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByText(/Admission: hold/);
  expect(screen.queryByLabelText("Selected host")).not.toBeInTheDocument();
  expect(screen.queryByText("Lease accounting ready")).not.toBeInTheDocument();
});
it("attaches the exact private scope before displaying normal payment", async () => {
  state.allowed = true; show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "reviewed" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } }); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } }); });
  expect(screen.queryByText("Lease accounting ready")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await waitFor(() => expect(screen.getByText("Lease accounting ready")).toBeInTheDocument());
  expect(state.events).toEqual(["offer", "attach"]);
  expect(screen.getByRole("link", { name: "Lease transfer and startup status" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/leases/lease");
});

it("renders supported runtime profiles using the server architecture contract", async () => {
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  expect(await screen.findByRole("option", { name: /reviewed-profile.*4096 context/ })).toBeInTheDocument();
});

it("releases creation idempotency after sealing so identical bytes can become a new revision", async () => {
  show(); await screen.findByRole("option", { name: /Private model/ });
  const user = userEvent.setup();
  const file = new File(["GGUF"], "model.gguf");
  for (let count = 1; count <= 2; count++) {
    await user.upload(screen.getByLabelText("GGUF file"), file);
    fireEvent.click(screen.getByRole("button", { name: "Upload new revision" }));
    await waitFor(() => expect(screen.getByLabelText("GGUF file")).not.toBeDisabled());
    expect(state.requestIds).toHaveLength(count);
    expect((screen.getByLabelText("GGUF file") as HTMLInputElement).files).toHaveLength(0);
  }
  expect(state.requestIds[0]).not.toEqual(state.requestIds[1]);
  expect(sessionStorage.length).toBe(0);
});

it("recovers lost completion responses without requesting a sealed revision write grant", async () => {
  state.sealedRetry = true;
  sessionStorage.setItem(`hm-model-create:${JSON.stringify(["tenant", "a".repeat(64), "model.gguf", "MIT", "model.gguf", 4])}`, "saved-request");
  show(); await screen.findByRole("option", { name: /Private model/ });
  fireEvent.change(screen.getByLabelText("GGUF file"), { target: { files: [new File(["GGUF"], "model.gguf")] } });
  fireEvent.click(screen.getByRole("button", { name: "Upload new revision" }));
  expect(await screen.findByText(/Upload already complete/)).toBeInTheDocument();
  expect(state.requestIds).toEqual(["saved-request"]);
  expect(state.events).toEqual([]);
  expect(sessionStorage.length).toBe(0);
});

it("switching revisions clears the profile and hides runtimes above detected context capacity", async () => {
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: /reviewed-profile.*4096 context/ });
  fireEvent.change(screen.getByLabelText("Runtime profile"), { target: { value: "reviewed-profile" } });
  expect(screen.getByRole("button", { name: "Validate runtime" })).not.toBeDisabled();
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "other" } }); });
  expect(screen.getByLabelText("Runtime profile")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Validate runtime" })).toBeDisabled();
  expect(screen.queryByRole("option", { name: /reviewed-profile.*4096 context/ })).not.toBeInTheDocument();
});


it("removes the original custom creation key when resuming after reload", async () => {
  state.resuming = true;
  const original = `hm-model-create:${JSON.stringify(["tenant", "a".repeat(64), "Custom name", "Custom license", "model.gguf", 4])}`;
  sessionStorage.setItem(original, "original-request");
  show(); await screen.findByRole("option", { name: /Custom name/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  fireEvent.change(screen.getByLabelText("GGUF file"), { target: { files: [new File(["GGUF"], "model.gguf")] } });
  fireEvent.click(screen.getByRole("button", { name: "Resume selected revision" }));
  await screen.findByText(/Upload complete/);
  expect(sessionStorage.getItem(original)).toBeNull();
  expect(state.requestIds).toHaveLength(0);
});

it("does not hash a model when its new revision license is empty", async () => {
  show(); await screen.findByRole("option", { name: /Private model/ });
  fireEvent.change(screen.getByLabelText("License"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("GGUF file"), { target: { files: [new File(["GGUF"], "model.gguf")] } });
  expect(screen.getByRole("button", { name: "Upload new revision" })).toBeDisabled();
  expect(state.hashReads).toBe(0);
});


it("reuses a validation request after a lost durable assignment response, including reload", async () => {
  state.loseValidationReply = true;
  const page = show(); await screen.findByRole("option", { name: /Private model/ });
  const select = async () => {
    await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
    await screen.findByRole("option", { name: /reviewed-profile.*4096 context/ });
    fireEvent.change(screen.getByLabelText("Runtime profile"), { target: { value: "reviewed-profile" } });
  };
  await select();
  fireEvent.click(screen.getByRole("button", { name: "Validate runtime" }));
  await screen.findByRole("alert");
  expect(state.validationIds).toHaveLength(1);
  page.unmount(); show(); await select();
  fireEvent.click(screen.getByRole("button", { name: "Validate runtime" }));
  await screen.findByText(/Lab validation requested/);
  expect(state.validationIds).toEqual([state.validationIds[0], state.validationIds[0]]);
  expect(sessionStorage.length).toBe(0);
});


it("creation metadata containing colons cannot collide with an interrupted upload key", async () => {
  state.loseCreateReply = true;
  show(); await screen.findByRole("option", { name: /Private model/ });
  fireEvent.change(screen.getByLabelText("Model name"), { target: { value: "Llama" } });
  fireEvent.change(screen.getByLabelText("License"), { target: { value: "Community:License" } });
  fireEvent.change(screen.getByLabelText("GGUF file"), { target: { files: [new File(["GGUF"], "model.gguf")] } });
  fireEvent.click(screen.getByRole("button", { name: "Upload new revision" }));
  await screen.findByRole("alert");
  expect(state.requestIds).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("Model name"), { target: { value: "Llama:Community" } });
  fireEvent.change(screen.getByLabelText("License"), { target: { value: "License" } });
  fireEvent.click(screen.getByRole("button", { name: "Upload new revision" }));
  await screen.findByText(/Upload complete/);
  expect(state.requestIds).toHaveLength(2);
  expect(state.requestIds[1]).not.toEqual(state.requestIds[0]);
});


it("renaming identical bytes creates a different request after a lost creation response", async () => {
  state.loseCreateReply = true;
  show(); await screen.findByRole("option", { name: /Private model/ });
  fireEvent.change(screen.getByLabelText("Model name"), { target: { value: "Llama" } });
  fireEvent.change(screen.getByLabelText("GGUF file"), { target: { files: [new File(["GGUF"], "first.gguf")] } });
  fireEvent.click(screen.getByRole("button", { name: "Upload new revision" }));
  await screen.findByRole("alert");
  fireEvent.change(screen.getByLabelText("GGUF file"), { target: { files: [new File(["GGUF"], "renamed.gguf")] } });
  fireEvent.click(screen.getByRole("button", { name: "Upload new revision" }));
  await screen.findByText(/Upload complete/);
  expect(state.requestIds).toHaveLength(2);
  expect(state.requestIds[1]).not.toEqual(state.requestIds[0]);
});

it("forgets the creation identity when an uploading revision is revoked", async () => {
  state.resuming = true; show(); await screen.findByRole("option", { name: /Custom name/ });
  const key = `hm-model-create:${JSON.stringify(["tenant", "a".repeat(64), "Custom name", "Custom license", "model.gguf", 4])}`;
  sessionStorage.setItem(key, "request");
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  fireEvent.click(await screen.findByRole("button", { name: "Revoke revision" }));
  await screen.findByText(/Revision revoked/);
  expect(sessionStorage.getItem(key)).toBeNull();
});

it("reuses the remembered lease offer instead of creating another after a reload", async () => {
  state.allowed = true;
  sessionStorage.setItem(`hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`, JSON.stringify({ id: "saved-offer" }));
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "reviewed" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } }); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } }); });
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await waitFor(() => expect(screen.getByText("Lease accounting ready")).toBeInTheDocument());
  expect(state.events).toEqual(["attach"]);
});

it("replaces a remembered offer that is no longer offered instead of reusing it", async () => {
  state.allowed = true; state.leaseStatus = "ended";
  const offerKey = `hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`;
  sessionStorage.setItem(offerKey, JSON.stringify({ id: "old-offer" }));
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "reviewed" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } }); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } }); });
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await waitFor(() => expect(screen.getByText("Lease accounting ready")).toBeInTheDocument());
  expect(state.events).toEqual(["offer", "attach"]);
  expect(JSON.parse(sessionStorage.getItem(offerKey) ?? "{}").id).toBe("lease");
});

it("creates a new revision right away when the remembered upload identity has expired", async () => {
  state.expiredFirst = true;
  show(); await screen.findByRole("option", { name: /Private model/ });
  const user = userEvent.setup();
  await user.upload(screen.getByLabelText("GGUF file"), new File(["GGUF"], "model.gguf"));
  fireEvent.click(screen.getByRole("button", { name: "Upload new revision" }));
  await waitFor(() => expect(screen.getByLabelText("GGUF file")).not.toBeDisabled());
  expect(state.requestIds).toHaveLength(2);
  expect(state.requestIds[0]).not.toEqual(state.requestIds[1]);
  expect(state.hashReads).toBe(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("revalidates the in-memory offer before retrying a placement whose reply was lost", async () => {
  state.allowed = true; state.loseAttachReply = true;
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "reviewed" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } }); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } }); });
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await screen.findByRole("alert");
  state.leaseStatus = "ended";
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await waitFor(() => expect(screen.getByText("Lease accounting ready")).toBeInTheDocument());
  expect(state.events.filter((event) => event === "offer")).toHaveLength(2);
});

it("rejects a wrongly selected resume file before reading it", async () => {
  state.resuming = true;
  show(); await screen.findByRole("option", { name: /Custom name/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await userEvent.setup().upload(screen.getByLabelText("GGUF file"), new File(["GGUF"], "other.gguf"));
  fireEvent.click(screen.getByRole("button", { name: "Resume selected revision" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Reselect the exact file");
  expect(state.hashReads).toBe(0);
});

it("withdraws a rejected offer before forgetting it", async () => {
  state.allowed = true; state.rejectAttach = true;
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "reviewed" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } }); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } }); });
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await screen.findByRole("alert");
  expect(state.events).toEqual(["offer", "attach", "close"]);
  expect(sessionStorage.getItem(`hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`)).toBeNull();
});

it("withdraws the open offer when the placement target changes", async () => {
  state.allowed = true; state.loseAttachReply = true;
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "reviewed" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } }); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } }); });
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await screen.findByRole("alert");
  expect(state.events).not.toContain("close");
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "" } }); });
  await vi.waitFor(() => expect(state.events).toContain("close"));
  expect(sessionStorage.getItem(`hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`)).toBeNull();
});


it("keeps the saved offer and blocks revision deletion when withdrawal fails", async () => {
  state.allowed = true; state.failClose = true;
  const offerKey = `hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`;
  sessionStorage.setItem(offerKey, JSON.stringify({ id: "lease" }));
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("button", { name: "Withdraw unpaid offer" });
  fireEvent.click(screen.getByRole("button", { name: "Request deletion" }));
  await screen.findByText("Withdrawal unavailable");
  expect(sessionStorage.getItem(offerKey)).not.toBeNull();
  expect(state.events).toEqual(["close"]);
});

it("can withdraw a recovered offer after admission is no longer allowed", async () => {
  const offerKey = `hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`;
  sessionStorage.setItem(offerKey, JSON.stringify({ id: "lease" }));
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw unpaid offer" }));
  await waitFor(() => expect(sessionStorage.getItem(offerKey)).toBeNull());
  expect(screen.getByLabelText("Private revision")).not.toBeDisabled();
  expect(state.events).toEqual(["close"]);
});


it("reuses the durable offer request id when the create response is lost", async () => {
  state.allowed = true; state.loseOfferReply = true;
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "reviewed" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } }); });
  await screen.findByRole("option", { name: "Selected host" });
  await act(async () => { fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } }); });
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await screen.findByText("Lost offer response");
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await screen.findByText("Lease accounting ready");
  expect(state.offerIds).toHaveLength(2);
  expect(state.offerIds[0]).toBe(state.offerIds[1]);
});

it("preserves the previous tenant's recovery key after switching tenants", async () => {
  const offerKey = `hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`;
  sessionStorage.setItem(offerKey, JSON.stringify({ id: "lease" }));
  const view = show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("button", { name: "Withdraw unpaid offer" });
  state.tenant = "second-tenant";
  view.rerender(<QueryClientProvider client={client}><PrivateModelsPage /></QueryClientProvider>);
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "other" } }); });
  expect(sessionStorage.getItem(offerKey)).not.toBeNull();
  expect(state.events).not.toContain("close");
});


it.each([404, 409])("clears an absent offer reference on withdrawal (%s)", async (status) => {
  state.leaseReadError = status;
  const offerKey = `hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`;
  sessionStorage.setItem(offerKey, JSON.stringify({ id: "lease" }));
  sessionStorage.setItem(offerKey + ":request", "request-id");
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw unpaid offer" }));
  await waitFor(() => expect(sessionStorage.getItem(offerKey)).toBeNull());
  expect(sessionStorage.getItem(offerKey + ":request")).toBeNull();
  expect(state.events).not.toContain("close");
  expect(screen.getByLabelText("Private revision")).not.toBeDisabled();
});


it.each(["ended", "refunded", "failed"])("creates a fresh checkout request after a remembered lease is %s", async (status) => {
  state.allowed = true; state.leaseStatus = status;
  const offerKey = `hm-model-offer:${JSON.stringify(["tenant", "revision", "scope", "host"])}`;
  sessionStorage.setItem(offerKey, JSON.stringify({ id: "old-lease" }));
  sessionStorage.setItem(offerKey + ":request", "old-request");
  show(); await screen.findByRole("option", { name: /Private model/ });
  await act(async () => { fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } }); });
  await screen.findByRole("option", { name: "Selected host" });
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await screen.findByText("Lease accounting ready");
  expect(state.offerIds).toHaveLength(1);
  expect(state.offerIds[0]).not.toBe("old-request");
  expect(sessionStorage.getItem(offerKey + ":request")).toBe(state.offerIds[0]);
  expect(JSON.parse(sessionStorage.getItem(offerKey)!).id).toBe("lease");
  expect(state.events).toEqual(["offer", "attach"]);
});
