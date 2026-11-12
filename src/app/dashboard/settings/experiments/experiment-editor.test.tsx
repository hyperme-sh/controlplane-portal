import { cleanup, act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExperimentEditor } from "./experiment-editor";
import { ConfigurationError, DraftValidationError } from "@/lib/experiment-configuration";
const state = vi.hoisted(() => ({ tenant: "00000000-0000-4000-8000-000000000001", token: "signed-session", request: vi.fn() }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: state.tenant }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: "tenant_session", accessToken: state.token }) }));
vi.mock("@/lib/experiment-configuration", async original => ({ ...await original<object>(), configurationRequest: state.request }));
afterEach(cleanup);
beforeEach(() => { state.token = "signed-session"; state.tenant = "00000000-0000-4000-8000-000000000001"; state.request.mockReset(); });
it("does not send requests without a signed session", () => {
  state.token = ""; render(<ExperimentEditor />);
  expect(screen.getByText(/Select a signed network/)).toBeInTheDocument(); expect(state.request).not.toHaveBeenCalled();
});
it("creates a disabled experiment only after loading and explicitly saving", async () => {
  state.request.mockResolvedValueOnce(null).mockResolvedValueOnce({ sequence: 1, experiments: [] });
  render(<ExperimentEditor />); expect(screen.queryByText("Save configuration")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Reload configuration"));
  await screen.findByText("Add experiment"); fireEvent.click(screen.getByText("Add experiment"));
  fireEvent.change(screen.getByLabelText("Name 1"), { target: { value: "welcome" } });
  fireEvent.change(screen.getByLabelText("Weights 1"), { target: { value: "0.25,0.75" } });
  fireEvent.click(screen.getByText("Save configuration")); await screen.findByText("Configuration saved.");
  expect(state.request.mock.calls[1][3]).toMatchObject({ previous: null, experiments: [{ key: "welcome", disabled: true, weights: [0.25,0.75] }] });
});
it("requires a reload after a competing update", async () => {
  state.request.mockResolvedValueOnce({ sequence: 4, experiments: [] }).mockRejectedValueOnce(new ConfigurationError("Configuration changed. Reload before saving again."));
  render(<ExperimentEditor />); fireEvent.click(screen.getByText("Reload configuration"));
  fireEvent.click(await screen.findByText("Save configuration"));
  await screen.findByText(/Configuration changed/); expect(screen.queryByText("Save configuration")).not.toBeInTheDocument();
  expect(state.request.mock.calls[1][3].previous).toBe(4);
});
it("ignores a late response after selecting another application", async () => {
  let finish!: (value: unknown) => void;
  state.request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render(<ExperimentEditor />); fireEvent.click(screen.getByText("Reload configuration"));
  fireEvent.change(screen.getByLabelText("Application"), { target: { value: "portal" } });
  await act(async () => { finish({ sequence: 1, experiments: [] }); });
  expect(screen.queryByText("Save configuration")).not.toBeInTheDocument();
  expect(state.request.mock.calls[0][2].aborted).toBe(true);
});
it("clears private configuration when the tenant changes", async () => {
  state.request.mockResolvedValueOnce({ sequence: 4, experiments: [] });
  const { rerender } = render(<ExperimentEditor />); fireEvent.click(screen.getByText("Reload configuration"));
  await screen.findByText("Save configuration"); state.tenant = "00000000-0000-4000-8000-000000000002";
  rerender(<ExperimentEditor />); await waitFor(() => expect(screen.queryByText("Save configuration")).not.toBeInTheDocument());
});

it("keeps invalid drafts editable without reloading their sequence", async () => {
  state.request.mockResolvedValueOnce({ sequence: 4, experiments: [] })
    .mockRejectedValueOnce(new DraftValidationError("Check weights before saving."))
    .mockResolvedValueOnce({ sequence: 5, experiments: [] });
  render(<ExperimentEditor />); fireEvent.click(screen.getByText("Reload configuration"));
  fireEvent.click(await screen.findByText("Add experiment"));
  fireEvent.change(screen.getByLabelText("Name 1"), { target: { value: "welcome" } });
  fireEvent.change(screen.getByLabelText("Weights 1"), { target: { value: "0.5,0.6" } });
  fireEvent.click(screen.getByText("Save configuration")); await screen.findByText("Check weights before saving.");
  expect(screen.getByLabelText("Name 1")).toHaveValue("welcome");
  expect(screen.getByLabelText("Weights 1")).toHaveValue("0.5,0.6");
  fireEvent.change(screen.getByLabelText("Weights 1"), { target: { value: "0.4,0.6" } });
  fireEvent.click(screen.getByText("Save configuration")); await screen.findByText("Configuration saved.");
  expect(state.request.mock.calls[2][3]).toMatchObject({ previous: 4, experiments: [{ key: "welcome", weights: [0.4,0.6] }] });
});

it("preserves displayed weights when removing duplicate-name drafts", async () => {
  state.request.mockResolvedValueOnce(null).mockResolvedValueOnce({ sequence: 1, experiments: [] });
  render(<ExperimentEditor />); fireEvent.click(screen.getByText("Reload configuration"));
  fireEvent.click(await screen.findByText("Add experiment")); fireEvent.click(screen.getByText("Add experiment"));
  fireEvent.change(screen.getByLabelText("Name 1"), { target: { value: "welcome" } });
  fireEvent.change(screen.getByLabelText("Name 2"), { target: { value: "welcome" } });
  fireEvent.change(screen.getByLabelText("Weights 1"), { target: { value: "0.1,0.9" } });
  fireEvent.change(screen.getByLabelText("Weights 2"), { target: { value: "0.3,0.7" } });
  fireEvent.click(screen.getAllByText("Remove experiment")[0]);
  expect(screen.getByLabelText("Weights 1")).toHaveValue("0.3,0.7");
  fireEvent.click(screen.getByText("Save configuration")); await screen.findByText("Configuration saved.");
  expect(state.request.mock.calls[1][3]).toMatchObject({ experiments: [{ key: "welcome", weights: [0.3,0.7] }] });
  expect(state.request.mock.calls[1][3].experiments[0]).not.toHaveProperty("draftId");
});
