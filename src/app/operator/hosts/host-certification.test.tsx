import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { HostCertificationPage } from "./host-certification";

const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal-fetch", () => ({ hypermeshFetch: fetcher, portalFetchStatus: () => null }));
vi.mock("@/lib/edge-openapi", () => ({ getEdgeAuthSnapshot: () => ({ tenantId: "network-a" }) }));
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
      recent_certification_jobs: [
        { job_id: "pending", protocol: "sustained-decode-v3", catalog_id: "model", status: "pending",
          completed_at: null, coverage: "pending" },
        { job_id: "earlier", protocol: "sustained-decode-v3", catalog_id: "model", status: "passed",
          completed_at: "2026-11-20T12:00:00Z", coverage: "incompatible_environment" },
      ],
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
  expect(screen.getByText(/Measurement pending/)).toBeInTheDocument();
  expect(screen.getByText(/Previous host environment/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /authorize|run certification/i })).toBeNull();
  expect(fetcher).toHaveBeenCalledWith("/api/v1/hypermesh/host-qualification/hosts");
});

const runtimeImage = "ghcr.io/hyperme-sh/runtime:v1.2.3";
const observedDigest = "sha256:" + "b".repeat(64);

it.each([
  { label: "tag only", image: runtimeImage, digest: undefined },
  { label: "tag and digest", image: runtimeImage, digest: observedDigest },
  { label: "legacy digest only", image: undefined, digest: observedDigest },
  { label: "missing metadata", image: null, digest: null },
])("shows the sustained benchmark runtime for $label", async ({ image, digest }) => {
  fetcher.mockResolvedValue({ next_cursor: null, hosts: [{
    device_id: "node-a", host_name: "J4012-1", class_id: "nx-volume",
    certificate_current: true, certification_state: "green", heartbeat_fresh: true,
    sell_state: "selling", certified_at: null, certificate_expires_at: null,
    latest_job: { status: "passed", completed_at: null, series_calibration: {
      protocol: "sustained-decode-v3", shape_signature: "shape",
      catalog_id: "model", context_tokens: 4096, runtime_image: image, runtime_image_sha256: digest,
      measurement_summary: { sample_count: 3, median_tok_s: 12, spread_tok_s: 0.04 },
      class_reference: null,
    } },
  }] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HostCertificationPage tenantId="network-a" enabled /></QueryClientProvider>);
  const runtime = await screen.findByText("Runtime image");
  expect(runtime.nextElementSibling).toHaveTextContent(image ?? "Tag not reported");
  if (digest) {
    expect(screen.getByText("Observed digest").nextElementSibling).toHaveTextContent(digest);
  } else {
    expect(screen.queryByText("Observed digest")).not.toBeInTheDocument();
  }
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

it("saves overrides with the fetched revision and resets them by writing a null policy", async () => {
  const profile = "c".repeat(64);
  const limits = { decode_lower_tolerance: 0.1, max_relative_spread: 0.2, thermal_slack_c: 15 };
  const endpoint = `/api/v1/hypermesh/host-qualification/profiles/${profile}/tolerances`;
  const metadata = { defaults: limits, overridden_metrics: [], reason: null };
  fetcher.mockResolvedValueOnce({ next_cursor: null, hosts: [{
    device_id: "host", host_name: "Test host", class_id: "nx-volume",
    certificate_current: true, certification_state: "green", heartbeat_fresh: true,
    sell_state: "selling", certified_at: null, certificate_expires_at: null,
    latest_job: { status: "passed", completed_at: null, series_calibration: {
      protocol: "sustained-decode-v3", profile_key: profile, shape_signature: "shape",
      catalog_id: "model", context_tokens: 4096, runtime_image_sha256: "digest",
      class_reference: null, measurement_summary: { sample_count: 3, median_tok_s: 10, spread_tok_s: 0.2 },
    } },
  }] }).mockResolvedValueOnce({ ...metadata, edit_revision: "default", policy: { ...limits, revision: "default", source: "default" } })
    .mockResolvedValueOnce({ ...metadata, overridden_metrics: ["decode_lower_tolerance"], edit_revision: "override", policy: { ...limits, revision: "override", source: "network" } })
    .mockResolvedValueOnce({ ...metadata, edit_revision: "clear", policy: { ...limits, revision: "default", source: "default" } });

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HostCertificationPage tenantId="network-a" enabled /></QueryClientProvider>);
  fireEvent.click(await screen.findByText(/v3 benchmark · passed/));
  fireEvent.click(screen.getByRole("button", { name: "Load network tolerances", hidden: true }));
  fireEvent.change(await screen.findByLabelText("Decode tolerance (fraction)"), { target: { value: "0.15" } });
  fireEvent.click(screen.getByLabelText("Override decode tolerance"));
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Reviewed exception" } });
  fireEvent.click(screen.getByRole("button", { name: "Save tolerances", hidden: true }));
  expect(fetcher).toHaveBeenNthCalledWith(3, endpoint, expect.objectContaining({
    method: "PUT", body: JSON.stringify({ tolerances: { decode_lower_tolerance: 0.15 }, expected_revision: "default", reason: "Reviewed exception" }),
  }));
  const reset = await screen.findByRole("button", { name: "Reset to defaults", hidden: true });
  fireEvent.change(screen.getByLabelText("Decode tolerance (fraction)"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Exception ended" } });
  fireEvent.click(reset);
  expect(fetcher).toHaveBeenNthCalledWith(4, endpoint, expect.objectContaining({
    method: "PUT", body: JSON.stringify({ tolerances: null, expected_revision: "override", reason: "Exception ended" }),
  }));
});

it.each([
  ["metal-llama-bench-depth-v1", "Metal"],
  ["vulkan-llama-bench-depth-v1", "Vulkan"],
])("shows native %s bounds without inventing unmeasured components", async (protocol, label) => {
  fetcher.mockResolvedValue({ next_cursor: null, hosts: [{
    device_id: "native", host_name: "Native host", class_id: "native",
    certificate_current: true, certification_state: "green", heartbeat_fresh: true,
    sell_state: "selling", certified_at: null, certificate_expires_at: null,
    latest_job: { status: "passed", completed_at: null, native_calibration: {
      protocol, profile_key: "a".repeat(64),
      profile: { catalog_id: "native-model", context_tokens: 4096, hardware_shape_signature: "shape" },
      reference_rate: 100, sample_count: 3, min_tok_s: 90, median_tok_s: 99, max_tok_s: 109,
      assigned_limits: {
        revision: "native-default-v1", source: "default", decode_lower_tolerance: 0.1, decode_upper_tolerance: 0.1,
      },
      suggestion: { status: "advisory", run_count: 4, host_count: 2, repeated_host_count: 2,
        changes: { decode_upper_tolerance: { active: 0.1, suggested: 0.15 } },
        replay: { pass_to_fail: 0, fail_to_pass: 1 } },
    } },
  }] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HostCertificationPage tenantId="network-a" enabled /></QueryClientProvider>);
  expect(await screen.findByText(`${label} benchmark · passed · 99 tok/s median`)).toBeInTheDocument();
  expect(screen.getByText("90%–110% of the class reference")).toBeInTheDocument();
  expect(screen.getByText("10% → 15%")).toBeInTheDocument();
  expect(screen.queryByText("Thermal slack")).not.toBeInTheDocument();
});
