import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PayoutLocation } from "./payout-location";
const fetcher = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { accessToken: "original" } }) }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "tenant" }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ accessToken: "bearer" }) }));
vi.mock("@/lib/connect-access", () => ({ connectScope: () => ({ tenant: "tenant", bearer: "bearer", original: "original" }), requireConnectScope: vi.fn() }));
vi.mock("@/lib/service-urls", () => ({ getPaymentServiceBaseUrl: () => "https://payment.test" }));
vi.mock("@/lib/verification", () => ({ verificationRequest: vi.fn() }));
beforeEach(() => { fetcher.mockReset(); vi.stubGlobal("fetch", fetcher); });
function fill() {
  for (const [label, value] of [["Street address", "1 Main St"], ["City", "Albany"], ["State or province", "NY"], ["Postal code", "12207"]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}
test("payment owner checks the address and edits clear the evidence", async () => {
  fetcher.mockResolvedValue({ ok: true, json: async () => ({ provider: "smarty", purpose: "payout-postal-location", status: "verified", county_fips: "36001", expires_at: Math.floor(Date.now()/1000)+200 }) });
  render(<PayoutLocation />); fill();
  fireEvent.click(screen.getByText("Verify payout address"));
  await screen.findByText(/Postal location verified/);
  expect(screen.getByText(/Complete or correct your Stripe payout address/)).toBeInTheDocument();
  expect(fetcher.mock.calls[0][0]).toBe("https://payment.test/api/v1/payments/connect/payout-location");
  expect(fetcher.mock.calls[0][1].headers["X-Auth-Session-Token"]).toBe("original");
  fireEvent.change(screen.getByLabelText("Apartment or unit"), { target: { value: "2" } });
  expect(screen.queryByText(/Postal location verified/)).toBeNull();
});
test("unavailable evidence never becomes verified", async () => {
  fetcher.mockResolvedValue({ ok: false });
  render(<PayoutLocation />); fill();
  fireEvent.click(screen.getByText("Verify payout address"));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not be verified"));
  expect(screen.queryByText(/Postal location verified/)).toBeNull();
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
