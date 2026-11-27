import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PortalFetchError } from "@/lib/portal-fetch";
import { createFleetApi, FLEET_URL, type ActionState, type HistoryRow, type ModelRevision, type ModelRow } from "./plane-api";
import { FleetWorkspace } from "./workspace";

const auth = vi.hoisted(() => ({
  admin: false, selected: "organization-one", token: "user-session", switching: false,
  identity: undefined as string | undefined,
  host: true as boolean | undefined, subject: "current-subject", tenant: "current-tenant",
}));
const plane = vi.hoisted(() => vi.fn());
const ownedHook = vi.hoisted(() => vi.fn());

vi.mock("@/components/configured-scope-sync", () => ({
  CurrentScopeSelector: () => null,
  NetworkAdministrationScopeAction: () => null,
  useAuthorityScopeIdentity: () => auth.identity,
  useSelectedKeyScope: () => auth.selected,
  useSelectedNetworkAdministration: () => auth.admin,
}));
vi.mock("@/components/tenant-session-context", () => ({
  useTenantSession: () => ({
    accessToken: auth.token, tokenKind: auth.token ? "tenant_session" : "none", switching: auth.switching,
  }),
}));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => true }));
vi.mock("@/hooks/use-portal-controls", () => ({
  usePortalControls: () => ({ data: auth.host === undefined ? undefined : { groups: auth.host ? ["host"] : [] } }),
}));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: auth.tenant }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { accountSubject: auth.subject } }) }));
vi.mock("@/hooks/use-hypermesh", () => ({
  hypermeshHostsQueryKey: (tenantId: string) => ["hypermesh", "hosts", tenantId],
  useOwnedHosts: (enabled: boolean) => ownedHook(enabled),
}));
vi.mock("@/lib/edge-openapi", () => ({
  getEdgeAuthSnapshot: () => ({
    tenantId: auth.tenant, accessToken: auth.token, tokenKind: auth.token ? "tenant_session" : "none",
  }),
}));
vi.mock("@/lib/portal-fetch", async original => ({
  ...await original<typeof import("@/lib/portal-fetch")>(),
  hypermeshFetch: plane,
}));

const OWNED = "c424c281-0550-4259-9a52-3f7485aec879";
const OTHER = "0b166f50-30a3-4d6e-b01b-36360820aef0";
const REVISION = "6432ca11-316c-4f42-8c3d-5b0958d09295";
const REQUEST = "a87c9dd4-e43a-45d2-b956-090193de73be";
const WHEN = "2026-11-25T12:00:00Z";
const HOST = {
  id: OWNED, host_name: "Owned workstation", serial: "owned", class_id: "agx-large",
  enrolled: true, path_b_state: "green", sell_state: "selling", last_heartbeat_at: WHEN,
};
const MODEL: ModelRevision = {
  revision_id: REVISION,
  model_id: "approved-model",
  title: "Approved model",
  file_hash: `sha256:${"a".repeat(64)}`,
  source_ref: `FyberLabs/example@${"b".repeat(40)}/model.gguf`,
  size_bytes: 1024, context_tokens: 4096, runtime: "nvidia",
  runtime_image: "ghcr.io/hyperme-sh/runtime:test",
  classes: ["agx-large"], bundles: ["thin-v1", "pack-v1"],
};
const MODEL_ROW: ModelRow = { request_id: REVISION, terms: MODEL };
const row = { request_id: REQUEST, kind: "benchmark", created_at: WHEN } as const satisfies HistoryRow;
const target = { device_id: OWNED, class_id: "agx-large", host_name: HOST.host_name };
const actionDetail: ActionState = {
  ...row, terms: { action: { kind: "benchmark", revision_id: REVISION, bundle: "pack-v1", interval_seconds: 7200 } },
  targets: [
    { device_id: OWNED, job_id: REQUEST, state: "retryable", reason: "model-run-failed" },
    { device_id: OTHER, job_id: null, state: "skipped", reason: "model-blocked-by-leaser" },
  ],
};

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const tree = () => <QueryClientProvider client={client}><FleetWorkspace /></QueryClientProvider>;
  const rendered = render(tree());
  return { rerender: () => rendered.rerender(tree()) };
}

function calls(suffix: string, method?: string) {
  return plane.mock.calls.filter(([path, options]) => path === FLEET_URL + suffix && (!method || options.method === method));
}

function payload(suffix: string, method: string, index = 0) {
  return JSON.parse(calls(suffix, method)[index][1].body as string);
}

beforeEach(() => {
  Object.assign(auth, {
    admin: false, selected: "organization-one", token: "user-session", switching: false,
    identity: undefined, host: true, subject: "current-subject", tenant: "current-tenant",
  });
  ownedHook.mockReset().mockImplementation((enabled: boolean) => ({ data: enabled ? [HOST] : undefined }));
  plane.mockReset().mockImplementation(async (path: string, init: RequestInit) => {
    const suffix = path.slice(FLEET_URL.length);
    if (suffix === "/admin/models" && init.method === "GET") return [MODEL_ROW];
    if (suffix.endsWith("/actions") && init.method === "GET") return [];
    if (suffix.endsWith("/actions/preview")) return { target_digest: "c".repeat(64), targets: [target] };
    if (suffix.endsWith("/actions") && init.method === "PUT") return actionDetail;
    if (suffix.endsWith("/runs")) return [];
    if (suffix.endsWith("/actions/" + REQUEST)) return actionDetail;
    throw new Error(`Unexpected Plane call ${init.method} ${suffix}`);
  });
});

afterEach(cleanup);

describe("benchmark and fleet scope", () => {
  it("refuses to use a changed tenant credential for a saved action", async () => {
    const api = createFleetApi(auth.tenant, auth.token);
    auth.token = "the-new-scope";
    await expect(api.apply("leaser", {
      selector: { device_ids: [OWNED] }, action: { kind: "retire" },
      request_id: REQUEST, target_digest: "c".repeat(64),
    })).rejects.toThrow("Your scope changed");
    expect(plane).not.toHaveBeenCalled();
  });

  it("waits for a selected tenant session and never treats a renter as a leaser", async () => {
    auth.admin = true;
    auth.selected = "network";
    auth.token = "";
    auth.switching = true;
    const { rerender } = show();
    expect(screen.getByText(/Establishing your selected scope/)).toBeInTheDocument();
    expect(plane).not.toHaveBeenCalled();
    auth.admin = false;
    auth.selected = "organization-one";
    auth.host = false;
    auth.token = "tenant-session";
    auth.switching = false;
    rerender();
    expect(screen.getByText(/host organization with leaser access/)).toBeInTheDocument();
    expect(plane).not.toHaveBeenCalled();
  });

  it("previews a class benchmark and confirms the exact admin targets before applying", async () => {
    auth.admin = true;
    auth.selected = "network";
    const user = userEvent.setup();
    show();
    const form = screen.getByRole("region", { name: "New fleet action" });
    expect(within(form).queryByRole("option", { name: "Retire hosts" })).toBeNull();
    expect(ownedHook).not.toHaveBeenCalledWith(true);
    await waitFor(() => expect(within(form).getByRole("option", { name: /Approved model/ })).toBeInTheDocument());
    await user.type(within(form).getByLabelText("Hardware class ID"), "agx-large");
    await user.selectOptions(within(form).getByLabelText("Model revision"), REVISION);
    await user.selectOptions(within(form).getByLabelText("Benchmark bundle"), "pack-v1");
    await user.type(within(form).getByLabelText("Repeat every (hours)"), "2");
    await user.click(within(form).getByRole("button", { name: "Preview targets" }));
    const confirmed = await within(form).findByRole("button", { name: "Apply action" });
    expect(confirmed).toBeDisabled();
    expect(within(form).getByText(HOST.host_name)).toBeInTheDocument();
    expect(calls("/admin/actions", "PUT")).toHaveLength(0);
    await user.click(within(form).getByLabelText("I confirm this action for the hosts shown."));
    await user.click(confirmed);
    await waitFor(() => expect(calls("/admin/actions", "PUT")).toHaveLength(1));
    expect(payload("/admin/actions", "PUT")).toEqual({
      ...payload("/admin/actions/preview", "POST"),
      selector: { class_id: "agx-large" },
      action: { kind: "benchmark", bundle: "pack-v1", revision_id: REVISION, interval_seconds: 7200 },
      request_id: expect.any(String), target_digest: "c".repeat(64),
    });
    expect(calls("/leaser/actions")).toHaveLength(0);
    expect(await screen.findByText("Blocked by the leaser’s model policy")).toBeInTheDocument();
    expect(screen.getByText("Skipped")).toBeInTheDocument();
    expect(screen.getByText("Retryable")).toBeInTheDocument();
  });

  it("keeps the catalog in network scope and saves a new revision only after validation and preview", async () => {
    auth.admin = true;
    auth.selected = "network";
    auth.identity = "selected-network";
    plane.mockImplementation(async (path: string, init: RequestInit) => {
      if (path.endsWith("/actions")) return [];
      if (path.endsWith("/models") && init.method === "GET") return [MODEL_ROW];
      const body = JSON.parse(init.body as string) as ModelRevision;
      if (path.endsWith("/models/preview")) return { model: body, affected_hosts: { "agx-large": [target] } };
      return { request_id: body.revision_id, terms: body };
    });
    const user = userEvent.setup();
    const { rerender } = show();
    const catalog = screen.getByRole("region", { name: "Benchmark catalog" });
    await user.click(within(catalog).getByRole("button", { name: "Preview model" }));
    expect(within(catalog).getByRole("alert")).toHaveTextContent("valid model ID");
    expect(calls("/admin/models/preview")).toHaveLength(0);
    await waitFor(() => expect(within(catalog).getByRole("option", { name: /Approved model/ })).toBeInTheDocument());
    await user.selectOptions(within(catalog).getByLabelText("Start from a saved revision"), REVISION);
    await user.click(within(catalog).getByRole("button", { name: "Preview model" }));
    const save = await within(catalog).findByRole("button", { name: "Save model revision" });
    expect(within(catalog).getByText(HOST.host_name)).toBeInTheDocument();
    expect(calls("/admin/models", "PUT")).toHaveLength(0);
    auth.selected = "";
    auth.admin = false;
    auth.token = "";
    auth.switching = true;
    rerender();
    expect(save).toBeDisabled();
    expect(calls("/admin/models", "PUT")).toHaveLength(0);
    auth.selected = "network";
    auth.admin = true;
    auth.token = "renewed-admin";
    auth.switching = false;
    rerender();
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() => expect(calls("/admin/models", "PUT")).toHaveLength(1));
    const sent = payload("/admin/models", "PUT");
    expect(sent).toEqual(payload("/admin/models/preview", "POST"));
    expect(sent.revision_id).not.toBe(REVISION);
    expect(sent.file_hash).toBe(MODEL.file_hash);
    auth.admin = false;
    auth.selected = "organization-one";
    auth.identity = "selected-organization-one";
    rerender();
    expect(screen.queryByRole("region", { name: "Benchmark catalog" })).toBeNull();
    expect(screen.queryByText(MODEL.title)).toBeNull();
    await waitFor(() => expect(calls("/leaser/actions", "GET")).toHaveLength(1));
  });

  it("limits a leaser to owned host actions and requires explicit retirement confirmation", async () => {
    const user = userEvent.setup();
    show();
    const form = screen.getByRole("region", { name: "New fleet action" });
    expect(screen.queryByRole("region", { name: "Benchmark catalog" })).toBeNull();
    expect(within(form).queryByRole("option", { name: "Benchmark" })).toBeNull();
    await user.selectOptions(within(form).getByLabelText("Action"), "retire");
    await user.click(within(form).getByRole("checkbox", { name: /Owned workstation/ }));
    await user.click(within(form).getByRole("button", { name: "Preview targets" }));
    const retire = await within(form).findByRole("button", { name: "Retire selected hosts" });
    expect(retire).toBeDisabled();
    expect(payload("/leaser/actions/preview", "POST")).toEqual({ selector: { device_ids: [OWNED] }, action: { kind: "retire" } });
    await user.click(within(form).getByLabelText("I confirm retirement of these hosts."));
    await user.click(retire);
    await waitFor(() => expect(calls("/leaser/actions", "PUT")).toHaveLength(1));
    expect(calls("/admin/models")).toHaveLength(0);
    expect(calls("/admin/actions", "PUT")).toHaveLength(0);
  });

  it("preserves a leaser preview across same-authority renewal and discards it on an organization change", async () => {
    const user = userEvent.setup();
    const { rerender } = show();
    const form = screen.getByRole("region", { name: "New fleet action" });
    await user.selectOptions(within(form).getByLabelText("Action"), "pause");
    await user.click(within(form).getByRole("checkbox", { name: /Owned workstation/ }));
    await user.click(within(form).getByRole("button", { name: "Preview targets" }));
    await user.click(await within(form).findByLabelText("I confirm this action for the hosts shown."));
    const apply = within(form).getByRole("button", { name: "Apply action" });
    expect(apply).toBeEnabled();

    auth.host = undefined;
    auth.token = "";
    auth.switching = true;
    rerender();
    expect(apply).toBeDisabled();
    await user.click(apply);
    expect(calls("/leaser/actions", "PUT")).toHaveLength(0);
    expect(ownedHook).toHaveBeenLastCalledWith(false);

    auth.token = "renewed-session";
    auth.switching = false;
    rerender();
    expect(apply).toBeDisabled();
    auth.host = true;
    rerender();
    expect(apply).toBeEnabled();
    expect(calls("/leaser/actions/preview", "POST")).toHaveLength(1);
    await user.click(apply);
    await waitFor(() => expect(calls("/leaser/actions", "PUT")).toHaveLength(1));

    await user.click(within(form).getByRole("button", { name: "Preview targets" }));
    expect(await within(form).findByRole("button", { name: "Apply action" })).toBeDisabled();
    auth.selected = "organization-two";
    auth.host = undefined;
    auth.token = "";
    rerender();
    expect(screen.queryByRole("region", { name: "Target preview" })).toBeNull();
  });

  it("requires a fresh preview after Plane rejects a changed target set", async () => {
    let attempts = 0;
    const fallback = plane.getMockImplementation();
    plane.mockImplementation(async (path: string, init: RequestInit) => {
      if (path.endsWith("/leaser/actions") && init.method === "PUT" && ++attempts === 1) {
        throw new PortalFetchError("Host selection changed; preview again", 409);
      }
      return fallback?.(path, init);
    });
    const user = userEvent.setup();
    show();
    const form = screen.getByRole("region", { name: "New fleet action" });
    await user.selectOptions(within(form).getByLabelText("Action"), "pause");
    await user.click(within(form).getByRole("checkbox", { name: /Owned workstation/ }));
    await user.click(within(form).getByRole("button", { name: "Preview targets" }));
    await user.click(await within(form).findByLabelText("I confirm this action for the hosts shown."));
    await user.click(within(form).getByRole("button", { name: "Apply action" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Host selection changed");
    expect(within(form).queryByRole("button", { name: "Apply action" })).toBeNull();
    await user.click(within(form).getByRole("button", { name: "Preview targets" }));
    expect(await within(form).findByRole("button", { name: "Apply action" })).toBeDisabled();
    expect(calls("/leaser/actions/preview", "POST")).toHaveLength(2);
  });

  it("displays benchmark failures apart from host certification and surfaces a refusal", async () => {
    plane.mockImplementation(async (path: string, init: RequestInit) => {
      const suffix = path.slice(FLEET_URL.length);
      if (suffix === "/leaser/actions" && init.method === "GET") return [row];
      if (suffix.endsWith("/actions/" + REQUEST)) return {
        ...actionDetail, targets: actionDetail.targets.slice(0, 1),
      };
      if (suffix.endsWith("/runs")) return [];
      if (suffix.endsWith("/actions/preview")) throw new PortalFetchError("Host is out of scope", 403);
      throw new Error(`Unexpected Plane call ${suffix}`);
    });
    const user = userEvent.setup();
    show();
    await user.selectOptions(await screen.findByLabelText("Action history"), REQUEST);
    expect(await screen.findByText("Model benchmark failed")).toBeInTheDocument();
    expect(screen.getByText("Retryable")).toBeInTheDocument();
    expect(screen.getByText("A network admin can request another benchmark.")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Your hosts" })).getByText(/^certified$/i)).toBeInTheDocument();
    const form = screen.getByRole("region", { name: "New fleet action" });
    await user.click(within(form).getByRole("checkbox", { name: /Owned workstation/ }));
    await user.type(within(form).getByLabelText("Model ID"), MODEL.model_id);
    await user.click(within(form).getByRole("button", { name: "Preview targets" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Plane refused this action for your current scope");
    expect(calls("/leaser/actions", "PUT")).toHaveLength(0);
  });
});
