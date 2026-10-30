import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostHoldPanel } from "./host-hold-panel";

const mocks = vi.hoisted(() => ({ useHostHold: vi.fn(), mutate: vi.fn() }));
vi.mock("@/hooks/use-host-hold", () => ({ useHostHold: mocks.useHostHold }));
const data = {
  held: true, state: "certifying", reason: "Certification window.",
  held_at: "2026-09-30T12:00:00Z", expires_at: "2026-10-01T12:00:00Z",
  catalog_id: "llama-3.1-8b-q4", job_id: "job-1", job_status: "pending",
  waiting_reason: "Insufficient disk space", next_steps: "Resolve the disk issue or clear the hold.",
  remaining_requirements: ["Complete certification successfully."],
};
describe("host hold recovery", () => {
  afterEach(cleanup);
  beforeEach(() => {
    mocks.mutate.mockReset();
    mocks.useHostHold.mockReturnValue({
      query: { data, isPending: false, isError: false },
      clear: { mutate: mocks.mutate, isPending: false, isError: false },
    });
  });
  it("explains the blocker and requires confirmation and a reason", () => {
    render(<HostHoldPanel deviceId="host-1" serial="AGX64-1" canClear />);
    expect(screen.getByText("Insufficient disk space")).toBeInTheDocument();
    expect(screen.getByText("Complete certification successfully.")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Clear scheduling hold" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Freed disk and stopped benchmark" } });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button);
    expect(mocks.mutate).toHaveBeenCalledWith("Freed disk and stopped benchmark");
  });
  it("shows clear state without a mutation button", () => {
    mocks.useHostHold.mockReturnValue({
      query: { data: { ...data, held: false, state: "clear" } }, clear: {},
    });
    render(<HostHoldPanel deviceId="host-1" serial="AGX64-1" canClear />);
    expect(screen.getByText("Scheduling hold is clear.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear scheduling hold" })).not.toBeInTheDocument();
  });
  it("warns that queued preemption can still end a lease", () => {
    mocks.useHostHold.mockReturnValue({
      query: { data: { ...data, state: "preempting" } }, clear: {},
    });
    render(<HostHoldPanel deviceId="host-1" serial="AGX64-1" canClear />);
    expect(screen.getByRole("alert")).toHaveTextContent("may still end the active lease");
  });
  it("does not fetch or offer to clear another organization's hold", () => {
    mocks.useHostHold.mockClear();
    render(<HostHoldPanel deviceId="host-1" serial="AGX64-1" canClear={false} />);
    expect(mocks.useHostHold).not.toHaveBeenCalled();
    expect(screen.queryByText(/Could not load hold details/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/Only this host's organization or host support/)).toBeInTheDocument();
  });
  it("keeps failures visible", () => {
    mocks.useHostHold.mockReturnValue({
      query: { data }, clear: { isError: true, error: new Error("Recovery unavailable") },
    });
    render(<HostHoldPanel deviceId="host-1" serial="AGX64-1" canClear />);
    expect(screen.getByRole("alert")).toHaveTextContent("Recovery unavailable");
  });
});
