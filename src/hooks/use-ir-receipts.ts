"use client";

import { PortalFetchError } from "@/lib/portal-fetch";
import { serviceFetch } from "@/lib/service-connectivity";
import { useQuery } from "@tanstack/react-query";

import { buildEdgeHeaders } from "@/lib/edge-headers";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { getHypermeshRouterBaseUrl } from "@/lib/service-urls";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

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
  const snap = getEdgeAuthSnapshot();
  const headers = new Headers(
    buildEdgeHeaders({
      mode: snap.mode,
      accessToken: snap.accessToken,
      apiKey: snap.apiKey,
      tenantId: snap.tenantId,
    }) as HeadersInit
  );
  const res = await serviceFetch("router", `${getHypermeshRouterBaseUrl()}/v1/ir/receipts`, {
    headers,
  });
  if (!res.ok) {
    throw new PortalFetchError("Export history request failed", res.status);
  }
  const body = (await res.json()) as { receipts?: IrReceipt[] };
  return body.receipts ?? [];
}

export function useIrReceipts(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: irReceiptsQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: fetchIrReceipts,
  });
}
