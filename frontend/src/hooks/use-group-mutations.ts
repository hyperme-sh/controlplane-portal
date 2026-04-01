"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { userServiceClient } from "@/lib/gateway-openapi";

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

