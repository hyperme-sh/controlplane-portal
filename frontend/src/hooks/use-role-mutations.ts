"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { userServiceClient } from "@/lib/gateway-openapi";

export function useAssignUserRole() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (body: { user_id: string; role_id: string }) => {
      const { data, error, response } = await userServiceClient().PATCH(
        "/api/v1/users/{user_id}/assign_role",
        {
          params: { path: { user_id: body.user_id } },
          body: { role_id: body.role_id },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`assign role: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Role assigned");
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to assign role");
    },
  });
}

export function useRemoveUserRole() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (body: { user_id: string; role_id: string }) => {
      const { data, error, response } = await userServiceClient().PATCH(
        "/api/v1/users/{user_id}/remove_role",
        {
          params: { path: { user_id: body.user_id } },
          body: { role_id: body.role_id },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`remove role: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Role unassigned");
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to unassign role");
    },
  });
}
