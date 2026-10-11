import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PayoutSetup } from "./payout-setup";
const fixture = vi.hoisted(() => ({ authenticated: true, enabled: true, creation_status: "bound" as string | null, profile: { legal_type: "individual", country: "US", state: "CA" } as object | null, mutate: vi.fn() }));
vi.mock("@/hooks/use-connect-onboarding", () => ({ useConnectOnboarding: () => ({ authenticated: fixture.authenticated, isPending: false, isError: false, data: { enabled: fixture.enabled, creation_status: fixture.creation_status, profile: fixture.profile } }), useOpenConnectOnboarding: () => ({ mutate: fixture.mutate, isPending: false, isError: false }) }));
afterEach(cleanup);
beforeEach(() => { fixture.authenticated = true; fixture.enabled = true; fixture.creation_status = "bound"; fixture.profile = { legal_type: "individual", country: "US", state: "CA" }; fixture.mutate.mockReset(); });
it("does not verify onboarding from a return", () => { render(<PayoutSetup callback="return" />); expect(screen.getByRole("status")).toHaveTextContent("have not been verified"); expect(fixture.mutate).not.toHaveBeenCalled(); });
it("waits for authentication before refreshing exactly once", async () => {
 fixture.authenticated = false; const view = render(<PayoutSetup callback="refresh" />); expect(fixture.mutate).not.toHaveBeenCalled(); fixture.authenticated = true; view.rerender(<PayoutSetup callback="refresh" />); await waitFor(() => expect(fixture.mutate).toHaveBeenCalledTimes(1)); expect(fixture.mutate.mock.calls[0][0]).toBeNull(); view.rerender(<PayoutSetup callback="refresh" />); expect(fixture.mutate).toHaveBeenCalledTimes(1);
});
it("does not refresh disabled sandbox setup", () => { fixture.enabled = false; render(<PayoutSetup callback="refresh" />); expect(screen.getByText("Sandbox payout setup is not enabled.")).toBeInTheDocument(); expect(fixture.mutate).not.toHaveBeenCalled(); });
it("blocks reconciliation attempts", () => { fixture.creation_status = "reconciliation_required"; render(<PayoutSetup />); expect(screen.getByRole("alert")).toHaveTextContent("requires reconciliation"); expect(screen.queryByRole("button", { name: "Continue to Stripe" })).not.toBeInTheDocument(); });
it("submits a profile on explicit form submission", async () => {
 fixture.profile = null; fixture.creation_status = null; render(<PayoutSetup />); await userEvent.type(screen.getByLabelText("US state code"), "ca"); await userEvent.click(screen.getByRole("button", { name: "Continue to Stripe" })); expect(fixture.mutate.mock.calls[0][0]).toEqual({ legal_type: "individual", country: "US", state: "CA" });
});
