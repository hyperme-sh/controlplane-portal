import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrivateModelsPage } from "./models-page";

const state = vi.hoisted(() => ({ allowed: false, enabled: true, events: [] as string[] }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "tenant" }) }));
vi.mock("@/hooks/use-account-me", () => ({ useAccountMe: () => ({ data: { id: "owner" } }) }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: {} }) }));
vi.mock("@/app/dashboard/hypermesh/role", () => ({ canStartRenterCheckout: () => state.enabled }));
vi.mock("@/lib/edge-openapi", () => ({ getEdgeAuthSnapshot: () => ({}) }));
vi.mock("@/lib/tenant-session", () => ({ checkoutMayStart: () => true }));
vi.mock("@/hooks/use-hypermesh", () => ({
  useHypermeshRenterHosts: () => ({ data: [{ device_id: "host", public_label: "Selected host", class_id: "agx", online: true, sell_state: "selling" }] }),
  useCreateHypermeshLease: () => ({ mutateAsync: async () => { state.events.push("offer"); return { id: "lease" }; } }),
}));
vi.mock("@/app/dashboard/hypermesh/components/renter-panels", () => ({ UsdcLeasePayment: () => <p>USDC checkout ready</p> }));
vi.mock("@/lib/portal-fetch", () => ({ hypermeshFetch: async (path: string, init?: RequestInit) => {
  if (init?.method === "POST") { state.events.push("attach"); return {}; }
  if (path.endsWith("runtime-profiles")) return [];
  if (path.endsWith("validations")) return [{ validation_id: "scope", profile_id: "reviewed", state: "reported", target: { class_id: "agx" }, admission: { status: state.allowed ? "allowed" : "hold" } }];
  return [{ revision_id: "revision", name: "Private model", state: "sealed", scan_status: "clean", files: [], inspection: { status: "detected", architecture: "llama" } }];
} }));

let client: QueryClient;
beforeEach(() => { state.allowed = false; state.enabled = true; state.events = []; client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); });
afterEach(() => { cleanup(); client.clear(); });
const show = () => render(<QueryClientProvider client={client}><PrivateModelsPage /></QueryClientProvider>);

it("requires renter authorization before displaying private model controls", () => {
  state.enabled = false; show();
  expect(screen.getByText(/Sign in with an active renter grant/)).toBeInTheDocument();
  expect(screen.queryByText("Upload or resume")).not.toBeInTheDocument();
});
it("a human hold cannot expose checkout or a selectable host", async () => {
  show(); await screen.findByRole("option", { name: /Private model/ });
  fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } });
  await screen.findByText(/Admission: hold/);
  expect(screen.queryByLabelText("Selected host")).not.toBeInTheDocument();
  expect(screen.queryByText("USDC checkout ready")).not.toBeInTheDocument();
});
it("attaches the exact private scope before displaying normal payment", async () => {
  state.allowed = true; show(); await screen.findByRole("option", { name: /Private model/ });
  fireEvent.change(screen.getByLabelText("Private revision"), { target: { value: "revision" } });
  await screen.findByRole("option", { name: "reviewed" });
  fireEvent.change(screen.getByLabelText("Approved runtime"), { target: { value: "scope" } });
  fireEvent.change(screen.getByLabelText("Selected host"), { target: { value: "host" } });
  expect(screen.queryByText("USDC checkout ready")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Attach model and open checkout" }));
  await waitFor(() => expect(screen.getByText("USDC checkout ready")).toBeInTheDocument());
  expect(state.events).toEqual(["offer", "attach"]);
});
