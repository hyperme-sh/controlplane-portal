import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PayoutSetup } from "./payout-setup";
const fixture = vi.hoisted(() => ({ live_transfers_enabled: false, refetch: vi.fn(), open: vi.fn(), authenticated: true, enabled: true, payout_location_enabled: false, access_policy: "express-probe/v1" as string | undefined, payout_method: "fiat_bank", admission: { legal_types: ["individual", "sole_proprietor", "company"], countries: ["US"], us_states: ["CA", "NY", "HI"] } as { legal_types: string[]; countries: string[]; us_states: string[] } | undefined, creation_status: "bound" as string | null, profile: { legal_type: "individual", country: "US", state: "CA" } as object | null, mutate: vi.fn(), providerData: null as object | null, providerMutate: vi.fn() }));
vi.mock("@/hooks/use-connect-onboarding", () => ({ useConnectOnboarding: () => ({ refetch: fixture.refetch, authenticated: fixture.authenticated, isPending: false, isError: false, data: { live_transfers_enabled: fixture.live_transfers_enabled, enabled: fixture.enabled, payout_location_enabled: fixture.payout_location_enabled, access_policy: fixture.access_policy, payout_method: fixture.payout_method, admission: fixture.admission, creation_status: fixture.creation_status, profile: fixture.profile } }), useConnectProviderAction: () => ({ data: fixture.providerData, mutate: fixture.providerMutate, isPending: false, isError: false }), useOpenConnectOnboarding: (...args: unknown[]) => { fixture.open(...args); return { mutate: fixture.mutate, isPending: false, isError: false }; } }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { accessToken: "original-browser-token" } }) }));
afterEach(cleanup);
beforeEach(() => { fixture.live_transfers_enabled = false; fixture.refetch.mockReset(); fixture.open.mockReset(); fixture.payout_location_enabled = false; fixture.authenticated = true; fixture.enabled = true; fixture.access_policy = "express-probe/v1"; fixture.payout_method = "fiat_bank"; fixture.admission = { legal_types: ["individual", "sole_proprietor", "company"], countries: ["US"], us_states: ["CA", "NY", "HI"] }; fixture.creation_status = "bound"; fixture.profile = { legal_type: "individual", country: "US", state: "CA" }; fixture.mutate.mockReset(); fixture.providerMutate.mockReset(); fixture.providerData = null; });
it("does not verify onboarding from a return", () => { render(<PayoutSetup callback="return" />); expect(screen.getByRole("status")).toHaveTextContent("have not been verified"); expect(fixture.mutate).not.toHaveBeenCalled(); });
it("waits for authentication before refreshing exactly once", async () => {
 fixture.authenticated = false; const view = render(<PayoutSetup callback="refresh" />); expect(fixture.mutate).not.toHaveBeenCalled(); fixture.authenticated = true; view.rerender(<PayoutSetup callback="refresh" />); await waitFor(() => expect(fixture.mutate).toHaveBeenCalledTimes(1)); expect(fixture.mutate.mock.calls[0][0]).toBeNull(); view.rerender(<PayoutSetup callback="refresh" />); expect(fixture.mutate).toHaveBeenCalledTimes(1);
});
it("does not refresh disabled payout setup", () => { fixture.enabled = false; render(<PayoutSetup callback="refresh" />); expect(screen.getByText(/Host payout setup is unavailable/)).toBeInTheDocument(); expect(fixture.mutate).not.toHaveBeenCalled(); });
it("blocks reconciliation attempts", () => { fixture.creation_status = "reconciliation_required"; render(<PayoutSetup />); expect(screen.getByRole("alert")).toHaveTextContent("Contact support to recover this payout setup"); expect(screen.queryByRole("button", { name: "Continue to Stripe" })).not.toBeInTheDocument(); });
it("submits a profile on explicit form submission", async () => {
 fixture.profile = null; fixture.creation_status = null; render(<PayoutSetup />); await userEvent.selectOptions(screen.getByLabelText("US state code"), "CA"); await userEvent.click(screen.getByRole("button", { name: "Continue to Stripe" })); expect(fixture.mutate.mock.calls[0][0]).toEqual({ legal_type: "individual", country: "US", state: "CA" });
});

it("uses explicit bound-account status and Dashboard actions", async () => {
 render(<PayoutSetup />);
 expect(fixture.providerMutate).not.toHaveBeenCalled();
 await userEvent.click(screen.getByRole("button", { name: "Check Stripe account status" }));
 expect(fixture.providerMutate).toHaveBeenCalledWith("status");
 await userEvent.click(screen.getByRole("button", { name: "Open Stripe Dashboard" }));
 expect(fixture.providerMutate.mock.calls[1][0]).toBe("dashboard-link");
});


it.each(["complete", "incomplete", "unknown"])("shows dated sandbox verification requirements as %s", (kyc_status) => {
 fixture.providerData = { capability_status: "active", identity_eligible: true,
  requirements_status: "unknown", kyc_status, observed_at: "2026-10-11T00:00:00Z" };
 render(<PayoutSetup />);
 expect(screen.getByText(new RegExp(`Stripe sandbox verification requirements: ${kyc_status}`))).toHaveTextContent("Live transfers remain disabled");
 expect(screen.getByText(/Checked 2026-10-11T00:00:00Z/)).toBeInTheDocument();
});

it("submits a US company in New York for method-aware server admission", async () => {
 fixture.profile = null; fixture.creation_status = null; render(<PayoutSetup />);
 await userEvent.selectOptions(screen.getByLabelText("Legal type"), "company");
 await userEvent.selectOptions(screen.getByLabelText("US state code"), "NY");
 await userEvent.click(screen.getByRole("button", { name: "Continue to Stripe" }));
 expect(fixture.mutate.mock.calls[0][0]).toEqual({ legal_type: "company", country: "US", state: "NY" });
 expect(screen.queryByText(/New York or Hawaii are not currently supported/)).not.toBeInTheDocument();
});
it("labels a saved company accurately", () => {
 fixture.profile = { legal_type: "company", country: "US", state: "HI" };
 render(<PayoutSetup />);
 expect(screen.getByText(/Saved profile: Company, US, HI/)).toBeInTheDocument();
});


it("limits USDC choices to server admission and supports foreign individuals", async () => {
 fixture.profile = null; fixture.creation_status = null; fixture.payout_method = "usdc";
 fixture.admission = { legal_types: ["individual", "sole_proprietor"], countries: ["CA", "US"], us_states: ["CA"] };
 render(<PayoutSetup />);
 expect(screen.queryByRole("option", { name: "Company" })).not.toBeInTheDocument();
 expect(screen.queryByRole("option", { name: "NY" })).not.toBeInTheDocument();
 expect(screen.queryByRole("option", { name: "HI" })).not.toBeInTheDocument();
 expect(screen.getByText(/USDC payouts support/)).toBeInTheDocument();
 expect(screen.getByRole("button", { name: "Continue to Stripe" })).toBeDisabled();
 await userEvent.selectOptions(screen.getByLabelText("Country code"), "CA");
 expect(screen.queryByLabelText("US state code")).not.toBeInTheDocument();
 await userEvent.click(screen.getByRole("button", { name: "Continue to Stripe" }));
 expect(fixture.mutate.mock.calls[0][0]).toEqual({ legal_type: "individual", country: "CA", state: null });
});
it("blocks new enrollment when admission choices are unavailable", () => {
 fixture.profile = null; fixture.creation_status = null; fixture.admission = undefined;
 render(<PayoutSetup />);
 expect(screen.getByRole("button", { name: "Continue to Stripe" })).toBeDisabled();
 expect(fixture.mutate).not.toHaveBeenCalled();
});


it.each([true, false])("shows bank checks separately from transfer readiness (%s)", checks_passed => {
 fixture.providerData = { capability_status: "active", identity_eligible: true, requirements_status: "none", observed_at: "2026-10-18T13:00:00Z",
  bank_destination: { checks_passed, reason: checks_passed ? "bank_checks_passed" : "payouts_not_enabled", observed_at: "2026-10-18T13:00:01Z" } };
 render(<PayoutSetup />);
 expect(screen.getByText(/Default USD bank checks:/)).toHaveTextContent(checks_passed ? "Passed" : "Not ready");
 expect(screen.getByText(/Default USD bank checks:/)).toHaveTextContent("Transfer readiness has not been verified");
 expect(screen.getByText(/Default USD bank checks:/)).toHaveTextContent(checks_passed ? "current payout requirements passed" : "payouts are not enabled");
});


it.each([true, false])("shows independent schedules without claiming withdrawal permissions (%s)", context_confirmed => {
 fixture.providerData = { capability_status: "active", identity_eligible: true, requirements_status: "none", observed_at: "2026-10-18T13:00:00Z",
  payout_schedules: { context_confirmed, platform_interval: "manual", recipient_interval: "daily", observed_at: "2026-10-18T13:00:01Z" } };
 render(<PayoutSetup />);
 expect(screen.getByText(/Payout schedules:/)).toHaveTextContent(context_confirmed ? "platform manual; recipient daily" : "platform unknown; recipient unknown");
 expect(screen.getByText(/Payout schedules:/)).toHaveTextContent("Schedule observations alone do not verify host withdrawal or schedule-editing permissions");
});


it.each([undefined, "unknown", "unrecognized-policy"])("refuses legacy fallback for a bound account with missing or unknown policy (%s)", access_policy => {
 fixture.access_policy = access_policy;
 render(<PayoutSetup callback="refresh" />);
 expect(screen.getByRole("alert")).toHaveTextContent("policy needs reconciliation");
 expect(fixture.mutate).not.toHaveBeenCalled();
 expect(screen.queryByRole("button", { name: "Open Stripe Dashboard" })).not.toBeInTheDocument();
});

vi.mock("./payout-location", () => ({ PayoutLocation: () => <div>Postal location form</div> }));
vi.mock("./embedded-payout-setup", () => ({ EmbeddedPayoutSetup: ({ livemode }: { livemode?: boolean }) => <div data-live={String(livemode)}>Embedded payout form</div> }));
it.each(["express-probe/v1", "embedded-api/v1"])("exposes enabled postal check for %s", policy => {
 fixture.access_policy = policy; fixture.payout_location_enabled = true;
 render(<PayoutSetup />);
 expect(screen.getByText("Postal location form")).toBeInTheDocument();
});


it("enrolls live accounts explicitly and enters embedded setup only after binding", async () => {
 fixture.live_transfers_enabled = true;
 fixture.access_policy = "embedded-api/v1";
 fixture.creation_status = null;
 fixture.profile = null;
 const view = render(<PayoutSetup callback="refresh" />);
 expect(fixture.mutate).not.toHaveBeenCalled();
 expect(fixture.open).toHaveBeenLastCalledWith("original-browser-token", true, undefined);
 expect(screen.queryByText("Embedded payout form")).not.toBeInTheDocument();
 await userEvent.selectOptions(screen.getByLabelText("US state code"), "CA");
 await userEvent.click(screen.getByRole("button", { name: "Set up Stripe account" }));
 expect(fixture.mutate).toHaveBeenCalledTimes(1);
 expect(fixture.mutate.mock.calls[0][0]).toEqual({ legal_type: "individual", country: "US", state: "CA" });
 fixture.mutate.mock.calls[0][1].onSuccess(null);
 expect(fixture.refetch).toHaveBeenCalledTimes(1);
 fixture.creation_status = "bound";
 view.rerender(<PayoutSetup callback="refresh" />);
 expect(screen.getByText("Embedded payout form")).toHaveAttribute("data-live", "true");
 expect(fixture.mutate).toHaveBeenCalledTimes(1);
 expect(screen.queryByRole("button", { name: "Continue to Stripe" })).not.toBeInTheDocument();
});

it("does not refresh a sandbox link for a live account", () => {
 fixture.live_transfers_enabled = true;
 render(<PayoutSetup callback="refresh" />);
 expect(fixture.mutate).not.toHaveBeenCalled();
});
