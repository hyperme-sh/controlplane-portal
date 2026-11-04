"use client";

import { useQuery } from "@tanstack/react-query";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type AiuditorMeta = {
  role: string;
  writer: string;
  parent: boolean;
};

export function useAiuditorMeta(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: ["aiuditor", "meta", tenantId] as const,
    enabled: edgeOn && enabled,
    queryFn: () => hypermeshFetch<AiuditorMeta>("/api/v1/aiuditor/meta"),
  });
}
