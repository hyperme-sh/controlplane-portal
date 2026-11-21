import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReviewQueue } from "./benchmark-review";

const fetcher = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({tenantId:"network-a"}));
vi.mock("@/lib/portal-fetch", () => ({hypermeshFetch:fetcher}));
vi.mock("@/lib/edge-openapi", () => ({getEdgeAuthSnapshot:()=>auth}));
const row = {
 run_id:"run-a",device_id:"host-a",state:"passed",decision:"pending",automatic:true,expires_at:"2030-01-01",
 manifest_sha256:"manifest-digest",evidence_sha256:"evidence-digest",
 manifest:{class_id:"agx-large",catalog_id:"model",quant:"Q4_K_M",context_tokens:4096,source_ref:"pinned",file_hash:"hash",image_digest:"runtime@digest"},
 evidence:{failure_code:"",software:{kernel:"tegra"},samples:[{measurement_id:"sample-1",tokens_per_second:12,thermal_c:null,sample_ms:100,context_elapsed_ms:10,cleanup_complete:true,tunnel_verified:true}]},
};
function show(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});render(<QueryClientProvider client={client}><ReviewQueue tenantId="network-a" enabled /></QueryClientProvider>);return userEvent.setup();}
beforeEach(()=>{auth.tenantId="network-a";fetcher.mockReset();fetcher.mockResolvedValue({runs:[row],next_cursor:null});});
afterEach(cleanup);
it("requires explicit evidence review and submits exact digests",async()=>{
 const user=show();await user.click(await screen.findByRole("button",{name:/Awaiting review/}));
 expect(screen.getByRole("button",{name:"Approve reference benchmark"})).toBeEnabled();
 expect(screen.getByText("Unavailable")).toBeInTheDocument();
 fetcher.mockResolvedValueOnce({run_id:row.run_id,published:true});
 fetcher.mockResolvedValueOnce({runs:[{...row,decision:"published"}],next_cursor:null});
 await user.click(screen.getByRole("button",{name:"Approve reference benchmark"}));
 await waitFor(()=>expect(fetcher).toHaveBeenCalledWith(expect.stringContaining("run-a/publish"),{method:"POST",body:JSON.stringify({manifest_sha256:"manifest-digest",evidence_sha256:"evidence-digest"})}));
 expect(await screen.findByText(/Reference benchmark published/)).toBeInTheDocument();
});
it("does not submit a selection after the network changes",async()=>{
 const user=show();await user.click(await screen.findByRole("button",{name:/Awaiting review/}));await user.click(screen.getByRole("checkbox"));auth.tenantId="network-b";
 await user.click(screen.getByRole("button",{name:"Reject benchmark"}));expect(screen.getByText(/Network changed/)).toBeInTheDocument();expect(fetcher.mock.calls.some(call=>call[1]?.method==="POST")).toBe(false);
});
it("keeps failed evidence unpublishable and allows an explicit new attempt",async()=>{
 fetcher.mockResolvedValue({runs:[{...row,state:"failed"}],next_cursor:null});const user=show();await user.click(await screen.findByRole("button",{name:/agx-large.*failed/}));await user.click(screen.getByRole("checkbox"));expect(screen.getByRole("button",{name:"Approve reference benchmark"})).toBeDisabled();
 await user.click(screen.getByRole("button",{name:"Authorize a new measurement attempt"}));await waitFor(()=>expect(fetcher).toHaveBeenCalledWith(expect.stringContaining("/retry"),{method:"POST",body:JSON.stringify({manifest_sha256:"manifest-digest"})}));
});
it("retains the review when publication fails",async()=>{
 const user=show();await user.click(await screen.findByRole("button",{name:/Awaiting review/}));await user.click(screen.getByRole("checkbox"));fetcher.mockRejectedValueOnce(new Error("A reference baseline already exists"));await user.click(screen.getByRole("button",{name:"Approve reference benchmark"}));expect(await screen.findByText("A reference baseline already exists")).toBeInTheDocument();expect(screen.getByRole("button",{name:"Reject benchmark"})).toBeEnabled();
});

it("offers new measurements when a passed benchmark is too old",async()=>{
 fetcher.mockResolvedValue({runs:[{...row,measurement_expires_at:"2020-01-01T00:00:00Z"}],next_cursor:null});
 const user=show();
 await user.click(await screen.findByRole("button",{name:/Measurements expired/}));
 await user.click(screen.getByRole("button",{name:"Authorize a new measurement attempt"}));
 await waitFor(()=>expect(fetcher).toHaveBeenCalledWith(expect.stringContaining("/retry"),expect.anything()));
 expect(await screen.findByText(/New measurement attempt authorized/)).toBeInTheDocument();
});
it("confirms a manual refresh and shows an alert on failure",async()=>{
 const user=show();
 await screen.findByRole("button",{name:/Awaiting review/});
 await user.click(screen.getByRole("button",{name:"Refresh benchmarks"}));
 expect(await screen.findByText("Benchmark list refreshed.")).toBeInTheDocument();
 fetcher.mockRejectedValueOnce(new Error("upstream unavailable"));
 await user.click(screen.getByRole("button",{name:"Refresh benchmarks"}));
 expect(await screen.findByText("Could not refresh benchmarks. Try again.")).toHaveAttribute("role","alert");
});

it("reviews Metal samples with the pinned executable and native context", async () => {
  const runtime = "a".repeat(64);
  fetcher.mockResolvedValue({runs: [{
    ...row,
    manifest: {...row.manifest, class_id: "darwin-arm64-lab", image_digest: null,
      measurement_protocol: "metal-llama-bench-depth-v1", runtime_sha256: runtime},
    evidence: {native: {cleanup_complete: true, samples: [{
      captured_at: "2026-11-18T22:00:00Z", device: "MTL0", average_ns: 800_000_000,
      generated_tokens: 32, depth_tokens: 4064, elapsed_ms: 900,
    }]}},
  }], next_cursor: null});
  const user = show();
  await user.click(await screen.findByRole("button", {name: /Awaiting review/}));
  expect(screen.getByRole("table", {name: "Independent native measurement samples"})).toBeInTheDocument();
  expect(screen.getByText(runtime)).toBeInTheDocument();
  expect(screen.getByText("MTL0")).toBeInTheDocument();
  expect(screen.getByText("40.00")).toBeInTheDocument();
});


it("does not confirm publication when the exact run is still pending after a receipt",async()=>{
 const user=show();await user.click(await screen.findByRole("button",{name:/Awaiting review/}));
 fetcher.mockResolvedValueOnce({run_id:row.run_id,published:true});
 await user.click(screen.getByRole("button",{name:"Approve reference benchmark"}));
 expect(await screen.findByRole("alert")).toHaveTextContent("the network has not confirmed it");
 expect(screen.queryByText(/Reference benchmark published/)).toBeNull();
});
