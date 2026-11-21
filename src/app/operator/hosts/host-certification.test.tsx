import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { HostCertificationPage } from "./host-certification";

const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal-fetch", () => ({ hypermeshFetch: fetcher }));
afterEach(() => { cleanup(); fetcher.mockReset(); });

it("shows network-wide totals and lists an online uncertified host as paused", async () => {
  fetcher.mockResolvedValue({
    fleet_counts: { selling: 7, offline: 5, paused: 3 },
    next_cursor: null,
    hosts: [{
      device_id: "node-a", host_name: "J4012-1", class_id: "nx-volume",
      certificate_current: false, certification_state: "uncertified",
      heartbeat_fresh: true, sell_state: "paused",
      certified_at: null, certificate_expires_at: null,
    }],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HostCertificationPage tenantId="network-a" enabled /></QueryClientProvider>);
  expect(await screen.findByRole("heading", { name: "J4012-1" })).toBeInTheDocument();
  const fleet = within(screen.getByLabelText("Fleet status"));
  for (const count of ["7", "5", "3"]) expect(fleet.getByText(count)).toBeInTheDocument();
  expect(screen.getByText("nx-volume · Paused")).toBeInTheDocument();
  expect(screen.getByText("Certification uncertified")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /authorize|run certification/i })).toBeNull();
  expect(fetcher).toHaveBeenCalledWith("/api/v1/hypermesh/host-qualification/hosts");
});
