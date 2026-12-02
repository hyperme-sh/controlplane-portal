"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccountingCapabilities } from "./use-accounting";
import { hypermeshFetch } from "@/lib/portal-fetch";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { usesHostedBuyerCheckout, usesInternalQuota } from "@/lib/public-runtime-config";
import { checkoutMayStart } from "@/lib/tenant-session";
import { paymentPollDelay, type LeasePayment } from "@/lib/lease-checkout";

export function useLeaseCheckout(leaseId: string | null) {
  const reservedComputeCheckout = usesHostedBuyerCheckout();
  const internal = usesInternalQuota();
  const caps = useAccountingCapabilities(!internal && !reservedComputeCheckout);
  const { scope } = caps;
  const qc = useQueryClient();
  const key = ["lease-payment", scope.tenantId, scope.organizationId, scope.subject, leaseId];
  const enabled = !internal && Boolean(leaseId && scope.enabled && (reservedComputeCheckout || caps.data?.checkout));
  const status = useQuery({
    queryKey: key, enabled, retry: false,
    queryFn: async ({signal}) => {
      const auth = getEdgeAuthSnapshot();
      if (!checkoutMayStart(auth) || auth.tenantId !== scope.tenantId || auth.organizationId !== scope.organizationId) throw new Error("Select the authorized checkout organization.");
      const row = await hypermeshFetch<LeasePayment>(`/api/v1/hypermesh/leases/${encodeURIComponent(leaseId!)}/payment`, {signal});
      const current = getEdgeAuthSnapshot();
      if (current.accessToken !== auth.accessToken || current.tenantId !== auth.tenantId || current.organizationId !== auth.organizationId || !checkoutMayStart(current)) throw new Error("Checkout authorization changed.");
      if (row.id !== leaseId) throw new Error("The payment owner returned a different lease.");
      return row;
    },
    refetchInterval: query => query.state.error ? false : paymentPollDelay(query.state.dataUpdateCount, query.state.data),
  });
  const pay = useMutation({
    mutationFn: async () => {
      const auth = getEdgeAuthSnapshot();
      if (!enabled || !checkoutMayStart(auth) || auth.tenantId !== scope.tenantId || auth.organizationId !== scope.organizationId) throw new Error("Select the authorized checkout organization.");
      const result = await hypermeshFetch<LeasePayment>(`/api/v1/hypermesh/leases/${encodeURIComponent(leaseId!)}/checkout`, {method: "POST"});
      const current = getEdgeAuthSnapshot();
      if (current.accessToken !== auth.accessToken || current.tenantId !== auth.tenantId || current.organizationId !== auth.organizationId || !checkoutMayStart(current)) throw new Error("Checkout authorization changed. Retry in the current organization.");
      if (result.id !== leaseId) throw new Error("The payment owner returned a different lease.");
      return result;
    },
    onSuccess: () => { void qc.invalidateQueries({queryKey: key}); },
  });
  return {scope, enabled, status, pay};
}
