import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConductorReload } from "./conductor-reload";
import { ConductorRecipe } from "./conductor-recipe";
import { TenantSessionProvider, type TenantSessionValue } from "@/components/tenant-session-context";
import { reloadAssignedConductor, type ReloadResult } from "@/lib/conductor-reload-client";
vi.mock("@/lib/conductor-reload-client", () => ({ reloadAssignedConductor: vi.fn() }));
const session: TenantSessionValue = { accessToken: "session", tokenKind: "tenant_session", switching: false, switchError: null };
const success: ReloadResult = { outcome: "reloaded", configuration: { schema: "hypermesh.conductor.effective.v1", tiers: { cheap: {
  model: "server-model", recipe_sha256: "a".repeat(64), max_output_tokens: 16, max_task_tokens: 0, max_task_output_tokens: 0, context_window_tokens: 0,
} } } };
function view(value = session, draft = false) {
  return <TenantSessionProvider value={value}>{draft && <ConductorRecipe />}<ConductorReload /></TenantSessionProvider>;
}
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.mocked(reloadAssignedConductor).mockReset(); });
it("is absent by default and refuses account-only or switching sessions", () => {
  const ui = render(view());
  expect(screen.queryByRole("button", { name: "Reload server recipe" })).toBeNull();
  vi.stubEnv("NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED", "true");
  for (const value of [{ ...session, tokenKind: "oidc" as const }, { ...session, switching: true }, { ...session, switchError: "failed" }]) {
    ui.rerender(view(value));
    expect(screen.getByRole("button", { name: "Reload server recipe" })).toBeDisabled();
  }
  expect(reloadAssignedConductor).not.toHaveBeenCalled();
});
it("shows the returned revision and preserves unsaved draft edits", async () => {
  vi.stubEnv("NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED", "true");
  vi.mocked(reloadAssignedConductor).mockResolvedValue(success);
  render(view(session, true));
  const model = within(screen.getByRole("group", { name: "cheap tier" })).getByLabelText("Model ID");
  fireEvent.change(model, { target: { value: "my-unsaved-draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Reload server recipe" }));
  expect(await screen.findByRole("status")).toHaveTextContent("a".repeat(64));
  expect(model).toHaveValue("my-unsaved-draft");
  expect(reloadAssignedConductor).toHaveBeenCalledTimes(1);
});
it.each(["rejected", "unavailable", "unknown"] as const)("shows %s without automatic retries", async outcome => {
  vi.stubEnv("NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED", "true");
  vi.mocked(reloadAssignedConductor).mockResolvedValue({ outcome });
  render(view()); fireEvent.click(screen.getByRole("button", { name: "Reload server recipe" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(outcome === "unknown" ? "It may have completed" : outcome === "rejected" ? "previous revision was retained" : "unavailable");
  expect(reloadAssignedConductor).toHaveBeenCalledTimes(1);
});
it("prevents duplicate clicks and discards a result after authority changes", async () => {
  vi.stubEnv("NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED", "true");
  let finish!: (value: ReloadResult) => void;
  vi.mocked(reloadAssignedConductor).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const ui = render(view());
  fireEvent.click(screen.getByRole("button", { name: "Reload server recipe" }));
  const busy = screen.getByRole("button", { name: /Reloading/ });
  expect(busy).toBeDisabled(); fireEvent.click(busy);
  expect(reloadAssignedConductor).toHaveBeenCalledTimes(1);
  const signal = vi.mocked(reloadAssignedConductor).mock.calls[0][0];
  ui.rerender(view({ ...session, accessToken: "new-session" }));
  expect(signal.aborted).toBe(true);
  await act(async () => finish(success));
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});
it("aborts a pending request on scope-keyed unmount", async () => {
  vi.stubEnv("NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED", "true");
  let finish!: (value: ReloadResult) => void;
  vi.mocked(reloadAssignedConductor).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const ui = render(view()); fireEvent.click(screen.getByRole("button", { name: "Reload server recipe" }));
  const signal = vi.mocked(reloadAssignedConductor).mock.calls[0][0];
  ui.unmount(); expect(signal.aborted).toBe(true);
  await act(async () => finish(success));
});
