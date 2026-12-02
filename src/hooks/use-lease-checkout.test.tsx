import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLeaseCheckout } from "./use-lease-checkout";
const state = vi.hoisted(() => ({
  auth: {mode:"oidc", tokenKind:"tenant_session", accessToken:"token", apiKey:null, tenantId:"tenant", organizationId:"org"},
  enabled:true, fetch:vi.fn(),
}));
vi.mock("@/lib/edge-openapi", () => ({getEdgeAuthSnapshot:()=>({...state.auth})}));
vi.mock("@/lib/portal-fetch", () => ({hypermeshFetch:state.fetch}));
vi.mock("./use-accounting", () => ({useAccountingCapabilities:()=>({scope:{tenantId:"tenant",organizationId:"org",subject:"user",enabled:true},data:{checkout:state.enabled}})}));
function wrapper({children}:{children:ReactNode}) {
  return <QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}>{children}</QueryClientProvider>;
}
const row = {id:"lease",status:"offered",payment_status:"pending",payment_currency:"usd"};
beforeEach(()=>{state.enabled=true;state.auth.accessToken="token";state.auth.organizationId="org";state.fetch.mockReset().mockResolvedValue(row);});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });
it("reads status and resumes the existing lease without caller URLs or a body",async()=>{
  const {result}=renderHook(()=>useLeaseCheckout("lease"),{wrapper});
  await waitFor(()=>expect(result.current.status.isSuccess).toBe(true));
  expect(state.fetch).toHaveBeenCalledWith("/api/v1/hypermesh/leases/lease/payment",expect.objectContaining({signal:expect.any(AbortSignal)}));
  await expect(result.current.pay.mutateAsync()).resolves.toEqual(row);
  expect(state.fetch).toHaveBeenCalledWith("/api/v1/hypermesh/leases/lease/checkout",{method:"POST"});
});
it("does not fetch or start checkout when the capability is absent",async()=>{
  state.enabled=false;const {result}=renderHook(()=>useLeaseCheckout("lease"),{wrapper});
  await expect(result.current.pay.mutateAsync()).rejects.toThrow("authorized checkout organization");
  expect(state.fetch).not.toHaveBeenCalled();
});
it("uses the signed-in lease owner endpoints for reserved compute without quota capabilities", async () => {
  vi.stubEnv("NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE", "true");
  state.enabled = false;
  const {result} = renderHook(() => useLeaseCheckout("lease"), {wrapper});
  await waitFor(() => expect(result.current.status.isSuccess).toBe(true));
  await expect(result.current.pay.mutateAsync()).resolves.toEqual(row);
  expect(state.fetch).toHaveBeenCalledWith("/api/v1/hypermesh/leases/lease/checkout", {method: "POST"});
});
it("rejects a checkout response after credentials change",async()=>{
  state.fetch.mockImplementation(async(_url,options)=>{if(options?.method==="POST")state.auth.accessToken="new-token";return row;});
  const {result}=renderHook(()=>useLeaseCheckout("lease"),{wrapper});
  await expect(result.current.pay.mutateAsync()).rejects.toThrow("authorization changed");
});
it("refuses a response bound to another lease",async()=>{
  state.fetch.mockResolvedValue({...row,id:"other"});const {result}=renderHook(()=>useLeaseCheckout("lease"),{wrapper});
  await expect(result.current.pay.mutateAsync()).rejects.toThrow("different lease");
});

it("does not display status delivered after authorization changes",async()=>{
  state.fetch.mockImplementation(async()=>{state.auth.accessToken="new-token";return row;});
  const {result}=renderHook(()=>useLeaseCheckout("lease"),{wrapper});
  await waitFor(()=>expect(result.current.status.isError).toBe(true));
  expect(result.current.status.data).toBeUndefined();
});

it("blocks Gateway checkout and status requests in an internal install", async () => {
  vi.stubEnv("NEXT_PUBLIC_PORTAL_INSTALL_MODE", "internal");
  vi.stubEnv("NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE", "true");
  const {result} = renderHook(() => useLeaseCheckout("lease"), {wrapper});
  expect(result.current.enabled).toBe(false);
  await expect(result.current.pay.mutateAsync()).rejects.toThrow("authorized checkout organization");
  expect(state.fetch).not.toHaveBeenCalled();
});
