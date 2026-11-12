import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotsPage } from "./bots-page";

const fixture = vi.hoisted(() => ({ token: "owner-a", enabled: true, fetch: vi.fn() }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: "tenant_session", accessToken: fixture.token, switching: false }) }));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => fixture.enabled }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "11111111-1111-4111-8111-111111111111" }) }));
vi.mock("@/lib/portal-fetch", () => ({ hypermeshFetch: fixture.fetch }));
const id = "22222222-2222-4222-8222-222222222222";
const session = "33333333-3333-4333-8333-333333333333";
const bot = { bot_id: id, platform: "linux", mode: "interactive", capabilities: ["desktop"], online: true,
  revoked: false, desired: "paused", assignment: null, tasks: [] };
const secret = "hm_bot_" + "a".repeat(64);

beforeEach(() => {
  fixture.token = "owner-a"; fixture.enabled = true; fixture.fetch.mockReset();
  fixture.fetch.mockImplementation(async (_path: string, init?: RequestInit) => init?.method === "POST"
    ? { bot, credential: secret } : { bots: [bot], next_cursor: null });
});
afterEach(cleanup);

describe("owner bot controls", () => {
  it("requires a current owner session before requesting data", () => {
    fixture.enabled = false;
    render(<BotsPage />);
    expect(screen.getByText(/Sign in and select your account/)).toBeInTheDocument();
    expect(fixture.fetch).not.toHaveBeenCalled();
  });

  it("shows online state and sends a scoped pause without a bot credential", async () => {
    const user = userEvent.setup();
    render(<BotsPage />);
    expect(await screen.findByText("Online · paused")).toBeInTheDocument();
    expect(screen.getByText("Capabilities: desktop")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(fixture.fetch).toHaveBeenCalledWith(`/api/v1/hypermesh/bots/${id}/control`,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ action: "pause" }) })));
    expect(JSON.stringify(fixture.fetch.mock.calls)).not.toContain(secret);
  });

  it("does not retain a one-time credential across owner changes", async () => {
    const user = userEvent.setup();
    const view = render(<BotsPage />);
    await user.click(screen.getByText("Add a bot"));
    await user.click(screen.getByRole("button", { name: "Register bot" }));
    expect(await screen.findByLabelText("Bot credential")).toHaveValue(secret);
    fixture.token = "owner-b";
    view.rerender(<BotsPage />);
    expect(screen.queryByLabelText("Bot credential")).not.toBeInTheDocument();
  });

  it("validates the local session before assigning and does not auto-resume", async () => {
    const user = userEvent.setup();
    render(<BotsPage />);
    const card = await screen.findByRole("region", { name: `Bot ${id}` });
    await user.click(within(card).getByText("Assignment and access"));
    await user.click(within(card).getByRole("button", { name: "Assign for one hour" }));
    expect(await screen.findByText(/Enter the session ID/)).toBeInTheDocument();
    expect(fixture.fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    await user.type(screen.getByLabelText(`Local session ID for ${id}`), session);
    await user.click(within(card).getByRole("button", { name: "Assign for one hour" }));
    await waitFor(() => expect(fixture.fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1));
    const [path, init] = fixture.fetch.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(path).toBe(`/api/v1/hypermesh/bots/${id}/assignment`);
    const payload = JSON.parse(init.body);
    expect(payload.session_id).toBe(session);
    expect(payload.assignment_id).toMatch(/^[a-f0-9-]{36}$/);
    expect(payload.expires_at).toBeGreaterThan(Date.now() / 1000 + 3500);
    expect(payload.expires_at).toBeLessThanOrEqual(Date.now() / 1000 + 3600);
  });

  it("surfaces refused changes without automatically repeating enrollment", async () => {
    const user = userEvent.setup();
    fixture.fetch.mockImplementation(async (_path: string, init?: RequestInit) => {
      if (init?.method === "POST") throw new Error("Current owner authority required");
      return { bots: [], next_cursor: null };
    });
    render(<BotsPage />);
    await user.click(screen.getByText("Add a bot"));
    await user.click(screen.getByRole("button", { name: "Register bot" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Current owner authority required");
    expect(fixture.fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  });
});
