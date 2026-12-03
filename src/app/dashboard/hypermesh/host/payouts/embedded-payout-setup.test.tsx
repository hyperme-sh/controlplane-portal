import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EmbeddedPayoutSetup } from "./embedded-payout-setup";
const fixtures = vi.hoisted(() => ({ tenant: "tenant", request: vi.fn(), initialize: vi.fn(), logout: vi.fn(), scope: vi.fn(), callback: undefined as undefined | (() => Promise<string>) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { accessToken: "original" } }) }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: fixtures.tenant }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ accessToken: "tenant-token", tokenKind: "tenant_session" }) }));
vi.mock("@/lib/connect-access", () => ({ connectScope: () => ({ tenant: fixtures.tenant }), requireConnectScope: fixtures.scope, connectAccessRequest: fixtures.request }));
vi.mock("@stripe/connect-js/pure", () => ({ loadConnectAndInitialize: fixtures.initialize }));
afterEach(cleanup);
beforeEach(() => {
 fixtures.tenant = "tenant"; fixtures.request.mockReset(); fixtures.scope.mockReset(); fixtures.logout.mockReset().mockResolvedValue(undefined); fixtures.callback = undefined;
 fixtures.request.mockResolvedValue({ publishable_key: "pk_test_fixture", enabled: true, maintenance_fenced: false, money_pending: false, requirements_known: true, requirements_count: 2, requirements_past_due: true });
 fixtures.initialize.mockReset().mockImplementation(({ fetchClientSecret }) => { fixtures.callback = fetchClientSecret; return { logout: fixtures.logout, create: () => Object.assign(document.createElement("div"), { setOnLoadError: vi.fn(), setOnExit: vi.fn() }) }; });
});
it("shows remediation and MFA without an Express link or synthetic readiness", async () => {
 render(<EmbeddedPayoutSetup />);
 expect(await screen.findByText(/2 verification requirements/)).toHaveTextContent("past due");
 expect(screen.getByRole("link", { name: /Verify identity/ })).toHaveAttribute("href", "/auth/step-up");
 expect(screen.queryByText(/Open Stripe Dashboard/)).not.toBeInTheDocument();
 expect(fixtures.initialize).not.toHaveBeenCalled();
});
it("tears down and refuses a late secret after tenant changes", async () => {
 const view = render(<EmbeddedPayoutSetup />);
 await waitFor(() => expect(screen.getByRole("button", { name: "Update payout details" })).toBeEnabled());
 await userEvent.click(screen.getByRole("button", { name: "Update payout details" }));
 await waitFor(() => expect(fixtures.callback).toBeDefined());
 let resolve!: (v: unknown) => void;
 fixtures.request.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
 const late = fixtures.callback!();
 fixtures.tenant = "other"; view.rerender(<EmbeddedPayoutSetup />);
 resolve({ client_secret: "DO_NOT_DELIVER", expires_at: new Date(Date.now()+120000).toISOString() });
 await expect(late).rejects.toThrow("unavailable");
 expect(fixtures.logout).toHaveBeenCalled();
 expect(screen.queryByText("DO_NOT_DELIVER")).not.toBeInTheDocument();
});

it("keeps write actions disabled until a status refresh clears the maintenance fence", async () => {
 fixtures.request.mockResolvedValue({ publishable_key: "pk_test_fixture", enabled: true, maintenance_fenced: true, money_pending: false, requirements_known: true, requirements_count: 0, requirements_past_due: false });
 render(<EmbeddedPayoutSetup />);
 expect(await screen.findByText(/account change is active/)).toBeInTheDocument();
 expect(screen.getByRole("button", { name: "Update payout details" })).toBeDisabled();
 expect(screen.getByRole("button", { name: "Complete missing payout details" })).toBeDisabled();
 await userEvent.click(screen.getByRole("button", { name: "Update payout details" }));
 expect(fixtures.initialize).not.toHaveBeenCalled();
 fixtures.request.mockResolvedValue({ publishable_key: "pk_test_fixture", enabled: true, maintenance_fenced: false, money_pending: false, requirements_known: true, requirements_count: 0, requirements_past_due: false });
 await userEvent.click(screen.getByRole("button", { name: "Refresh payout status" }));
 await waitFor(() => expect(screen.getByRole("button", { name: "Update payout details" })).toBeEnabled());
 expect(screen.getByRole("button", { name: "Complete missing payout details" })).toBeEnabled();
});


it("loads the runtime publishable key without a frontend build variable", async () => {
 render(<EmbeddedPayoutSetup />);
 await waitFor(() => expect(screen.getByRole("button", { name: "Update payout details" })).toBeEnabled());
 await userEvent.click(screen.getByRole("button", { name: "Update payout details" }));
 await waitFor(() => expect(fixtures.initialize).toHaveBeenCalled());
 expect(fixtures.initialize.mock.calls[0][0].publishableKey).toBe("pk_test_fixture");
});

it("resumes Stripe-authenticated onboarding with the original grant", async () => {
 fixtures.request.mockImplementation(async (_scope, path) => {
  if (path === "account-session") return { client_secret: "fixture", expires_at: new Date(Date.now() + 60000).toISOString() };
  return {
   publishable_key: "pk_test_fixture", enabled: true, maintenance_fenced: true, money_pending: false,
   stripe_details_reuse_available: true,
   pending_grant: { grant_id: "original-grant", purpose: "onboarding", reuse_stripe_details: true },
  };
 });
 render(<EmbeddedPayoutSetup />);
 await userEvent.click(await screen.findByRole("button", { name: "Resume Stripe setup" }));
 await waitFor(() => expect(fixtures.callback).toBeDefined());
 const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
 try {
  document.dispatchEvent(new Event("visibilitychange"));
  await expect(fixtures.callback!()).resolves.toBe("fixture");
  expect(fixtures.request).toHaveBeenCalledWith(expect.anything(), "account-session", {
   purpose: "onboarding", grant_id: "original-grant", reuse_stripe_details: true,
  });
 } finally {
  visibility.mockRestore();
 }
});

it("shows verified identity and bank while payouts are disabled", async () => {
 fixtures.request.mockImplementation(async (_scope, path) => path === "native-readiness?summary=true"
  ? { mode: "live", identity: "verified", destination: "verified", schedules_confirmed: true,
      access_state: "active", payout_controls_ready: true, location_verified: true, transfers_enabled: true, payouts_enabled: false }
  : { publishable_key: "pk_live_fixture", enabled: true, activation_available: true });
 render(<EmbeddedPayoutSetup livemode />);
 await userEvent.click(await screen.findByRole("button", { name: "Check payout readiness" }));
 expect(await screen.findByText("Hypermesh bank payouts are unavailable in this environment.")).toBeInTheDocument();
 expect(screen.getAllByText("Verified")).toHaveLength(2);
});

it("activates secure payout setup without bank approval or another Stripe session", async () => {
 let active = false;
 fixtures.request.mockImplementation(async (_scope, path) => {
  if (path === "access-status") return {
   publishable_key: "pk_test_fixture", activation_available: true, enabled: active,
   maintenance_fenced: false, money_pending: false, bank_approval_required: true,
  };
  if (path === "access-policy/activate") {
   active = true;
   return { activated: true };
  }
  throw new Error("Unexpected native operation");
 });
 render(<EmbeddedPayoutSetup />);
 await userEvent.click(await screen.findByRole("button", { name: "Activate secure payout setup" }));
 await waitFor(() => expect(screen.getByRole("button", { name: "Update payout details" })).toBeEnabled());
 expect(fixtures.request).toHaveBeenCalledWith(expect.anything(), "access-policy/activate", {});
 expect(fixtures.request.mock.calls.map(([, path]) => path)).toEqual([
  "access-status", "access-policy/activate", "access-status",
 ]);
 expect(screen.queryByRole("button", { name: /Approve the bank details/ })).not.toBeInTheDocument();
 expect(fixtures.initialize).not.toHaveBeenCalled();
});

it.each([false, undefined])("refuses readiness when current payout controls are %s", async (controlsReady) => {
 fixtures.request.mockImplementation(async (_scope, path) => path === "native-readiness?summary=true"
  ? { mode: "live", identity: "verified", destination: "verified", schedules_confirmed: true,
      access_state: "active", payout_controls_ready: controlsReady, approval_current: true,
      location_verified: true, transfers_enabled: true, payouts_enabled: true }
  : { publishable_key: "pk_live_fixture", enabled: true, activation_available: true });
 render(<EmbeddedPayoutSetup livemode />);
 await userEvent.click(await screen.findByRole("button", { name: "Check payout readiness" }));
 expect(await screen.findByText(/Current owner and bank checks could not be confirmed/)).toBeInTheDocument();
 expect(screen.queryByText("USD payout setup checks passed.")).not.toBeInTheDocument();
 expect(fixtures.request.mock.calls.map(([, path]) => path)).toEqual(["access-status", "native-readiness?summary=true"]);
});

it("hides native bank actions when the recipient is not eligible", async () => {
 fixtures.request.mockResolvedValue({ policy: "embedded-api/v1", publishable_key: "pk_test_fixture", enabled: false, activation_available: false, maintenance_fenced: false, money_pending: false, requirements_known: true, requirements_count: 0, requirements_past_due: false });
 render(<EmbeddedPayoutSetup />);
 expect(await screen.findByText(/No current verification requirements reported/)).toBeInTheDocument();
 expect(screen.queryByRole("button", { name: "Activate secure payout setup" })).not.toBeInTheDocument();
 expect(screen.getByRole("button", { name: "Update payout details" })).toBeDisabled();
});

it("offers explicit reactivation for a disabled native policy", async () => {
 fixtures.request.mockResolvedValue({ policy: "embedded-api/v1", publishable_key: "pk_test_fixture", enabled: false, requirements_known: true, requirements_count: 0 });
 render(<EmbeddedPayoutSetup />);
 await userEvent.click(await screen.findByRole("button", { name: "Activate secure payout setup" }));
 expect(fixtures.request).toHaveBeenCalledWith(expect.anything(), "access-policy/activate", {});
});

it.each([
 [false, "pk_test_fixture", true],
 [false, "pk_live_fixture", false],
 [true, "pk_test_fixture", false],
 [true, "pk_live_fixture", true],
] as const)("requires matching account mode %s and key %s", async (livemode, key, allowed) => {
 fixtures.request.mockResolvedValue({ publishable_key: key, enabled: true, maintenance_fenced: false, money_pending: false, requirements_known: true, requirements_count: 0 });
 render(<EmbeddedPayoutSetup livemode={livemode} />);
 await screen.findByText(/No current verification requirements reported/);
 const button = screen.getByRole("button", { name: "Update payout details" });
 if (allowed) {
  expect(button).toBeEnabled();
  await userEvent.click(button);
  await waitFor(() => expect(fixtures.initialize).toHaveBeenCalled());
  expect(fixtures.initialize.mock.calls[0][0].publishableKey).toBe(key);
 } else {
  expect(button).toBeDisabled();
  await userEvent.click(button);
  expect(fixtures.initialize).not.toHaveBeenCalled();
 }
});
