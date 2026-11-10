"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { publicSetting } from "@/lib/public-runtime-config";
import { legacyEdgeClient } from "@/lib/legacy-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export const appConfigurationQueryKey = (tenantId: string | null) =>
  ["app-configuration", tenantId] as const;

export function useAppConfiguration() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled({ requireTenant: false });
  return useQuery({
    queryKey: appConfigurationQueryKey(tenantId),
    enabled: enabled && publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") !== "true",
    queryFn: async () => {
      const { data, error, response } = await legacyEdgeClient().GET(
        "/api/v1/app_configuration/"
      );
      if (error) throw error;
      if (!response.ok)
        throw new Error(`app_configuration: ${response.status}`);
      return data;
    },
  });
}

/** Persist preferred AI model via the existing control-plane edge user_preferences write. */
export function useSetPreferredModel() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();

  return useMutation({
    mutationFn: async (model_name: string) => {
      const name = model_name.trim();
      if (!name) throw new Error("Model name cannot be empty");
      const { error, response } = await legacyEdgeClient().PUT(
        "/api/v1/ai/set_model_preference/{model_name}",
        { params: { path: { model_name: name } } }
      );
      if (error) throw error;
      if (!response.ok && response.status !== 204) {
        throw new Error(`set model preference: ${response.status}`);
      }
    },
    onSuccess: () => {
      toast.success("Preferred model saved");
      void qc.invalidateQueries({
        queryKey: appConfigurationQueryKey(tenantId),
      });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to save preferred model");
    },
  });
}
