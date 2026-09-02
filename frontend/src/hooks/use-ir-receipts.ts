"use client";

import { useQuery } from "@tanstack/react-query";

import { buildGatewayHeaders } from "@/lib/gateway-headers";
import { getGatewayAuthSnapshot } from "@/lib/gateway-openapi";
import { getHypermeshRouterBaseUrl } from "@/lib/service-urls";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export type IrReceipt = {
  receipt_id: string;
  who: string;
  why: string;
  what_left: string;
  class: string;
  decision: "allow" | "hold";
  time: string;
  lease_id?: string;
  tenant_id?: string;
};

export const irReceiptsQueryKey = (tenantId: string | null) =>
  ["hypermesh", "ir-receipts", tenantId] as const;

async function fetchIrReceipts(): Promise<IrReceipt[]> {
  const snap = getGatewayAuthSnapshot();
  const headers = new Headers(
    buildGatewayHeaders({
      mode: snap.mode,
      accessToken: snap.accessToken,
      apiKey: snap.apiKey,
      tenantId: snap.tenantId,
    }) as HeadersInit
  );
  const res = await fetch(`${getHypermeshRouterBaseUrl()}/v1/ir/receipts`, {
    headers,
  });
  if (!res.ok) {
    throw new Error(`IR receipts: ${res.status}`);
  }
  const body = (await res.json()) as { receipts?: IrReceipt[] };
  return body.receipts ?? [];
}

export function useIrReceipts(enabled: boolean) {
  const { tenantId } = useTenant();
  const gatewayOn = useGatewayQueryEnabled();
  return useQuery({
    queryKey: irReceiptsQueryKey(tenantId),
    enabled: gatewayOn && enabled,
    queryFn: fetchIrReceipts,
  });
}
