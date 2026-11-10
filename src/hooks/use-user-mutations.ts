"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { userServiceClient } from "@/lib/edge-openapi";
import { userServiceFetch } from "@/lib/portal-fetch";

import type { UsersListParams } from "./use-users";
import { usersListQueryKey } from "./use-users";
import { useTenant } from "@/lib/tenant-context";

export function useCreateUser() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (body: {
      email: string;
      first_name: string;
      last_name: string;
      gender?: string;
      is_active?: boolean;
    }) => {
      const { data, error, response } = await userServiceClient().POST(
        "/api/v1/users",
        {
          body: {
            email: body.email,
            first_name: body.first_name,
            last_name: body.last_name,
            gender: body.gender ?? "unspecified",
            is_active: body.is_active ?? true,
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create user: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("User created");
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to create user");
    },
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (userId: string) => {
      await userServiceFetch<void>(`/api/v1/users/${userId}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      toast.success("Tenant user deactivated");
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["groups"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to deactivate tenant user");
    },
  });
}

export function useInvalidateUserLists() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return (params: UsersListParams) =>
    qc.invalidateQueries({ queryKey: usersListQueryKey(tenantId, params) });
}
