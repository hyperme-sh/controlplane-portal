"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { userServiceClient } from "@/lib/gateway-openapi";
import { userServiceFetch } from "@/lib/portal-fetch";

export function useCreateGroup() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (body: {
      name: string;
      description?: string | null;
      role_id: string;
    }) => {
      const { data, error, response } = await userServiceClient().POST(
        "/api/v1/groups",
        {
          body: {
            name: body.name,
            description: body.description ?? null,
            role_id: body.role_id,
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create group: ${response.status}`);
      return data;
    },
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: ["users"] });
    },
    onSuccess: () => {
      toast.success("Group created");
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["groups"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to create group");
    },
  });
}

export function useAddGroupMember() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (body: { user_id: string; group_id: string }) => {
      const { data, error, response } = await userServiceClient().POST(
        "/api/v1/users/{user_id}/groups/{group_id}",
        {
          params: {
            path: { user_id: body.user_id, group_id: body.group_id },
          },
        }
      );
      if (error) throw error;
      if (!response.ok)
        throw new Error(`add group member: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Member added to group");
      void qc.invalidateQueries({ queryKey: ["groups"] });
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to add member");
    },
  });
}

export function useRemoveGroupMember() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (body: { user_id: string; group_id: string }) => {
      await userServiceFetch<void>(
        `/api/v1/users/${body.user_id}/groups/${body.group_id}`,
        { method: "DELETE" }
      );
    },
    onSuccess: () => {
      toast.success("Member removed from group");
      void qc.invalidateQueries({ queryKey: ["groups"] });
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to remove member");
    },
  });
}

