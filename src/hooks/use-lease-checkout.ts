"use client";
import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccountingCapabilities } from "./use-accounting";
import { hypermeshFetch, paymentServiceFetch } from "@/lib/portal-fetch";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { usesHostedBuyerCheckout, usesInternalQuota } from "@/lib/public-runtime-config";
import { checkoutMayStart } from "@/lib/tenant-session";
import { leaseAcceptsCard, paymentPollDelay, type CardBillingAddress, type CardPayment, type LeasePayment } from "@/lib/lease-checkout";

export function useLeaseCheckout(leaseId: string | null) {
  const reservedComputeCheckout = usesHostedBuyerCheckout();
  const internal = usesInternalQuota();
  const caps = useAccountingCapabilities(!internal && !reservedComputeCheckout);
  const { scope } = caps;
  const qc = useQueryClient();
  const key = ["lease-payment", scope.tenantId, scope.organizationId, scope.subject, leaseId];
  const enabled = !internal && Boolean(leaseId && scope.enabled && (reservedComputeCheckout || caps.data?.checkout));
  const pollStart = useRef(0);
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
    refetchInterval: query => query.state.error ? false : paymentPollDelay(Math.max(0, query.state.dataUpdateCount - pollStart.current), query.state.data),
  });
  function currentAuthorization() {
    const auth = getEdgeAuthSnapshot();
    if (!enabled || !checkoutMayStart(auth) || auth.tenantId !== scope.tenantId || auth.organizationId !== scope.organizationId) {
      throw new Error("Select the authorized payment organization.");
    }
    return auth;
  }

  const pay = useMutation({
    mutationFn: async (address: CardBillingAddress) => {
      const auth = currentAuthorization();
      const lease = status.data;
      if (!leaseAcceptsCard(lease) || lease.id !== leaseId) {
        throw new Error("This lease is not awaiting a card payment.");
      }
      const billing = lease.billing_record_id;
      const result = await paymentServiceFetch<CardPayment>(
        `/api/v1/payments/usd/lease-payments/${encodeURIComponent(billing)}/card-payment`,
        { method: "POST", headers: { "Idempotency-Key": billing }, body: JSON.stringify(address) },
      );
      if (currentAuthorization().accessToken !== auth.accessToken) {
        throw new Error("Payment authorization changed. Retry in the current organization.");
      }
      if (result.billing_record_id !== billing || result.currency !== "usd") {
        throw new Error("The payment owner returned a different payment.");
      }
      return result;
    },
  });
  const refreshPayment = () => {
    pollStart.current = qc.getQueryState(key)?.dataUpdateCount ?? 0;
    return qc.invalidateQueries({ queryKey: key, exact: true });
  };
  return {scope, enabled, status, pay, currentAuthorization, refreshPayment};
}
