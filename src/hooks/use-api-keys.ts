"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { apiKeysServiceClient } from "@/lib/edge-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export const apiKeysQueryKey = (tenantId: string | null) =>
  ["api-keys", tenantId] as const;

export function useApiKeysList() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: apiKeysQueryKey(tenantId),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await apiKeysServiceClient().GET(
        "/api/v1/api-keys"
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`api keys: ${response.status}`);
      return (data ?? []) as RenterApiKey[];
    },
  });
}

export function useCreateApiKey() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    gcTime: 0, // The create response contains a one-time credential.
    mutationFn: async (body: {
      name?: string | null;
      scopes?: string[];
      purpose?: "renter" | "ir" | "service";
    }) => {
      const { data, error, response } = await apiKeysServiceClient().POST(
        "/api/v1/api-keys",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create api key: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("API key created — copy the secret now");
      void qc.invalidateQueries({ queryKey: apiKeysQueryKey(tenantId) });
    },
    onError: (e: Error) => toast.error(e.message || "Create failed"),
  });
}

export type ApiKeyMappedLease = {
  lease_id: string;
  catalog_id?: string | null;
};

export type RenterApiKey = {
  id: string;
  tenant_id?: string;
  key_prefix: string;
  name?: string | null;
  scopes?: string[];
  created_at: string;
  revoked_at?: string | null;
  purpose?: "renter" | "ir" | "service" | null;
  last_used_at?: string | null;
  mapped_lease?: ApiKeyMappedLease | null;
};

export function useRevokeApiKey() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (keyId: string) => {
      const { error, response } = await apiKeysServiceClient().DELETE(
        "/api/v1/api-keys/{key_id}",
        { params: { path: { key_id: keyId } } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`revoke: ${response.status}`);
    },
    onSuccess: () => {
      toast.success("API key revoked");
      void qc.invalidateQueries({ queryKey: apiKeysQueryKey(tenantId) });
    },
    onError: (e: Error) => toast.error(e.message || "Revoke failed"),
  });
}

export function useRenameApiKey() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: { keyId: string; name: string | null }) => {
      const { data, error, response } = await apiKeysServiceClient().PATCH(
        "/api/v1/api-keys/{key_id}",
        { params: { path: { key_id: body.keyId } }, body: { name: body.name } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`rename: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("API key renamed");
      void qc.invalidateQueries({ queryKey: apiKeysQueryKey(tenantId) });
    },
    onError: (e: Error) => toast.error(e.message || "Rename failed"),
  });
}
