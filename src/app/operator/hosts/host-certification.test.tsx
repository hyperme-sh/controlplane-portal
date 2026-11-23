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
  expect(screen.getByText("No current v3 benchmark series reported.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /authorize|run certification/i })).toBeNull();
  expect(fetcher).toHaveBeenCalledWith("/api/v1/hypermesh/host-qualification/hosts");
});

it.each(["assigned", "current", "absent"])("shows certification limits from %s policy", async (mode) => {
  fetcher.mockResolvedValue({
    next_cursor: null,
    hosts: [{
      device_id: "node-a", host_name: "J4012-1", class_id: "nx-volume",
      certificate_current: true, certification_state: "green",
      heartbeat_fresh: true, sell_state: "selling",
      certified_at: null, certificate_expires_at: null,
      latest_job: {
        status: "passed", completed_at: "2026-11-23T12:00:00Z",
        series_calibration: {
          protocol: "sustained-decode-v3",
          shape_signature: "sha256:" + "a".repeat(64),
          catalog_id: "qwen-test",
          runtime_image_sha256: "sha256:" + "b".repeat(64),
          context_tokens: 4096,
          measurement_summary: { sample_count: 3, median_tok_s: 13.75, spread_tok_s: 0.04 },
          class_reference: null,
          ...(mode === "assigned" ? { suggestion: {
            status: "advisory", run_count: 4, host_count: 2, repeated_host_count: 2,
            changes: { decode_lower_tolerance: { active: 0.10, suggested: 0.15 } },
            replay: { pass_to_fail: 0, fail_to_pass: 2 },
          } } : {}),
          ...(mode !== "absent" ? { current_limits: {
            decode_lower_tolerance: 0.10, max_relative_spread: 0.20, thermal_slack_c: 15,
          } } : {}),
          ...(mode === "assigned" ? { assigned_limits: {
            revision: "v3-default-v1", source: "default",
            decode_lower_tolerance: 0.12, max_relative_spread: 0.20, thermal_slack_c: 15,
          } } : {}),
        },
      },
    }],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HostCertificationPage tenantId="network-a" enabled /></QueryClientProvider>);
  expect(await screen.findByText(/v3 benchmark · passed · 13.75 tok\/s median/)).toBeInTheDocument();
  expect(screen.getByText(/qwen-test · 4,096 context tokens/)).toBeInTheDocument();
  expect(screen.getByText("0.04 tok/s")).toBeInTheDocument();
  expect(screen.getByText("No matched reference reported")).toBeInTheDocument();
  if (mode !== "absent") {
    expect(screen.getByText(`At least ${mode === "assigned" ? 88 : 90}% of the class reference`)).toBeInTheDocument();
    expect(screen.getByText("At most 20% of the series median")).toBeInTheDocument();
    expect(screen.getByText(/Up to 15 °C/)).toBeInTheDocument();
  } else {
    expect(screen.queryByText("Current certification limits")).not.toBeInTheDocument();
  }
  if (mode === "assigned") {
    expect(screen.getByText("Certification limits at assignment")).toBeInTheDocument();
    expect(screen.getByText("Policy v3-default-v1 · default")).toBeInTheDocument();
    expect(screen.getByText("10% → 15%")).toBeInTheDocument();
    expect(screen.getByText("Replay · 0 pass to fail · 2 fail to pass")).toBeInTheDocument();
    expect(screen.getByText("Advisory only")).toBeInTheDocument();
  }
});
