import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { server } from "@/test/setup";
import {
  aiUsageHistoryKey, aiUsageSummaryKey, cryptoBudgetsKey,
  useAiInference, useAiUsageHistory, useAiUsageSummary,
} from "./use-ai";

const tenant = vi.hoisted(() => ({ id: "00000000-0000-0000-0000-000000000001" }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: tenant.id }) }));
vi.mock("./use-query-enabled", () => ({ useEdgeQueryEnabled: () => true }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const A = "00000000-0000-0000-0000-000000000001";
const B = "00000000-0000-0000-0000-000000000002";
const AI_BASE = process.env.NEXT_PUBLIC_AI_SERVICE_URL ?? "http://127.0.0.1:8006";
const body = { prompt: "test", model: "gpt-test", billing_mode: "none" as const };
let client: QueryClient;
let spent: number;
let reads: { history: number; summary: number };

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
function select(id: string) {
  tenant.id = id;
  setGatewayAuthSnapshot({ mode: "oidc", accessToken: "test-access-token", apiKey: null,
    tenantId: id, tokenKind: "tenant_session" });
}
function keys(id: string) {
  return [aiUsageHistoryKey(id, 50, 0, undefined),
    aiUsageHistoryKey(id, 10, 10, "11111111-1111-1111-1111-111111111111"),
    aiUsageSummaryKey(id), cryptoBudgetsKey(id)];
}
function useObservedUsage() {
  return { history: useAiUsageHistory(), filtered: useAiUsageHistory(10, 10, "11111111-1111-1111-1111-111111111111"),
    summary: useAiUsageSummary(), infer: useAiInference() };
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } });
  select(A); spent = 0; reads = { history: 0, summary: 0 };
  server.use(
    http.get(`${AI_BASE}/api/v1/ai/usage/history`, () => {
      reads.history++;
      return HttpResponse.json({ items: [], total: spent, limit: 50, offset: 0 });
    }),
    http.get(`${AI_BASE}/api/v1/ai/usage/summary`, () => {
      reads.summary++;
      return HttpResponse.json({ total_cost_usd: String(spent), total_input_tokens: spent, total_output_tokens: spent });
    }),
    http.post(`${AI_BASE}/api/v1/ai/inference`, () => {
      spent++;
      return HttpResponse.json({ text: "ok", model: "gpt-test", input_tokens: 1,
        output_tokens: 1, cost_usd: "0", inference_id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee" });
    }),
  );
});
afterEach(() => { cleanup(); client.clear(); });

it("refreshes active summary and every history variant after success without polling, only for the request tenant", async () => {
  const untouched = { marker: "other tenant" };
  keys(B).forEach(key => client.setQueryData(key, untouched));
  client.setQueryData(cryptoBudgetsKey(A), { items: [] });
  const { result } = renderHook(useObservedUsage, { wrapper });
  await waitFor(() => expect(result.current.filtered.isSuccess && result.current.summary.isSuccess && result.current.history.isSuccess).toBe(true));
  expect(reads).toEqual({ history: 2, summary: 1 });
  await act(async () => { await result.current.infer.mutateAsync(body); });
  await waitFor(() => {
    expect(result.current.history.data?.total).toBe(1);
    expect(result.current.filtered.data?.total).toBe(1);
    expect(result.current.summary.data?.total_input_tokens).toBe(1);
  });
  expect(reads).toEqual({ history: 4, summary: 2 });
  expect(client.getQueryState(cryptoBudgetsKey(A))?.isInvalidated).toBe(true);
  for (const key of keys(B)) {
    expect(client.getQueryData(key)).toBe(untouched);
    expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  }
});

it("does not refresh or fabricate usage when inference fails", async () => {
  server.use(http.post(`${AI_BASE}/api/v1/ai/inference`, () => HttpResponse.json({ message: "inference refused" }, { status: 503 })));
  client.setQueryData(cryptoBudgetsKey(A), { items: [] });
  const { result } = renderHook(useObservedUsage, { wrapper });
  await waitFor(() => expect(result.current.filtered.isSuccess && result.current.summary.isSuccess && result.current.history.isSuccess).toBe(true));
  await act(async () => { await expect(result.current.infer.mutateAsync(body)).rejects.toBeDefined(); });
  expect(reads).toEqual({ history: 2, summary: 1 });
  expect(result.current.history.data?.total).toBe(0);
  expect(result.current.summary.data?.total_input_tokens).toBe(0);
  for (const key of keys(A)) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
});

it("keeps a delayed success bound to the original request tenant after selection changes", async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let requestedTenant: string | null = null;
  server.use(http.post(`${AI_BASE}/api/v1/ai/inference`, async ({ request }) => {
    requestedTenant = request.headers.get("X-Tenant-ID");
    await pending;
    return HttpResponse.json({ text: "ok" });
  }));
  keys(B).forEach(key => client.setQueryData(key, { marker: B }));
  client.setQueryData(cryptoBudgetsKey(A), { items: [] });
  // Keep old-tenant observers active to exercise the interval before their
  // component rerenders; invalidation must not fetch with tenant B's transport.
  const observed = renderHook(useObservedUsage, { wrapper });
  await waitFor(() => expect(observed.result.current.filtered.isSuccess && observed.result.current.summary.isSuccess && observed.result.current.history.isSuccess).toBe(true));
  const { result, rerender } = renderHook(useAiInference, { wrapper });
  let completion!: ReturnType<typeof result.current.mutateAsync>;
  act(() => { completion = result.current.mutateAsync(body); });
  try {
    await waitFor(() => expect(requestedTenant).toBe(A));
    select(B); rerender();
    await act(async () => { release(); await completion; });
  } finally { release(); }
  expect(reads).toEqual({ history: 2, summary: 1 });
  for (const key of keys(A)) {
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    expect(client.getQueryState(key)?.fetchStatus).toBe("idle");
  }
  for (const key of keys(B)) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
});
