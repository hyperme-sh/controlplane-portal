import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MachinesPage } from "./machines-page";

const state = vi.hoisted(() => ({ tenant: "one", scope: "org-one", reads: 0, writes: 0, fail: false, empty: false, switching: false, issueGate: undefined as Promise<void> | undefined, secret: "one-time-secret" }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: state.tenant }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { accountSubject: "owner" } }) }));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => true }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ switching: state.switching }) }));
vi.mock("@/components/configured-scope-sync", () => ({ useSelectedKeyScope: () => state.scope }));
vi.mock("@/lib/portal-fetch", () => ({ hypermeshFetch: async (_path: string, options?: RequestInit) => {
  if (options?.method === "POST") { state.writes++; if (state.issueGate) await state.issueGate; state.fail = true; return { id: "issued", token: state.secret }; }
  state.reads++;
  if (state.fail) throw new Error("503");
  if (state.empty) return [];
  return [{ id: "existing", site_id: state.tenant, name: "Existing machine", credential_prefix: "prefix", revoked_at: "2026-01-01", token: "must-not-be-cached" }];
} }));
let client: QueryClient;
beforeEach(() => {
  state.tenant = "one"; state.scope = "org-one"; state.reads = 0; state.writes = 0; state.fail = false; state.empty = false; state.switching = false; state.issueGate = undefined;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => { cleanup(); client.clear(); });
const frame = () => <QueryClientProvider client={client}><MachinesPage /></QueryClientProvider>;

it("loads existing and revoked metadata on entry without creating a credential", async () => {
  render(frame());
  expect(screen.getByText("Loading machine credentials…")).toBeInTheDocument();
  expect(await screen.findByText(/Existing machine/)).toHaveTextContent("revoked");
  expect(state.writes).toBe(0);
  expect(state.reads).toBe(1);
  expect(JSON.stringify(client.getQueryCache().getAll().map(query => query.state.data))).not.toContain("must-not-be-cached");
});

it("preserves issuance success when refreshing metadata fails and retries only the list", async () => {
  const view = render(frame());
  await screen.findByText(/Existing machine/);
  await userEvent.setup().type(screen.getByLabelText("Site id"), "new-site");
  await userEvent.setup().click(screen.getByRole("button", { name: "Register machine" }));
  expect(await screen.findByText(state.secret)).toBeInTheDocument();
  expect(screen.getByText("Machine registered.")).toBeInTheDocument();
  const retry = await screen.findByRole("button", { name: "Retry credential list" });
  expect(state.writes).toBe(1);
  state.fail = false;
  await userEvent.setup().click(retry);
  await screen.findByText(/Existing machine/);
  expect(state.writes).toBe(1);
  state.scope = "org-two";
  view.rerender(frame());
  expect(screen.queryByText(state.secret)).not.toBeInTheDocument();
  await screen.findByText(/Existing machine/);
  state.tenant = "two";
  view.rerender(frame());
  expect(screen.queryByText(state.secret)).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByText(/Existing machine/)).toHaveTextContent("two"));
  expect(state.writes).toBe(1);
});

it("shows an empty state only after a successful metadata read", async () => {
  state.empty = true;
  render(frame());
  expect(screen.getByText("Loading machine credentials…")).toBeInTheDocument();
  expect(await screen.findByText("No machine credentials in this scope.")).toBeInTheDocument();
  expect(state.writes).toBe(0);
});

it("preserves unfinished form state through same-scope credential renewal", async () => {
  const view = render(frame());
  await screen.findByText(/Existing machine/);
  await userEvent.setup().type(screen.getByLabelText("Site id"), "draft-site");
  state.switching = true;
  view.rerender(frame());
  expect(screen.queryByRole("button", { name: "Register machine" })).not.toBeInTheDocument();
  state.switching = false;
  view.rerender(frame());
  expect(screen.getByLabelText("Site id")).toHaveValue("draft-site");
  expect(state.writes).toBe(0);
});

it("retains an issuance result arriving during same-scope credential renewal", async () => {
  let finish!: () => void;
  state.issueGate = new Promise<void>(resolve => { finish = resolve; });
  const view = render(frame());
  await screen.findByText(/Existing machine/);
  await userEvent.setup().type(screen.getByLabelText("Site id"), "pending-site");
  await userEvent.setup().click(screen.getByRole("button", { name: "Register machine" }));
  state.switching = true;
  view.rerender(frame());
  await act(async () => { finish(); });
  expect(state.reads).toBe(1);
  expect(screen.queryByText(state.secret)).not.toBeInTheDocument();
  state.switching = false;
  view.rerender(frame());
  expect(await screen.findByText(state.secret)).toBeInTheDocument();
  expect(state.writes).toBe(1);
});
