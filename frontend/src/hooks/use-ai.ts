"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { aiServiceClient } from "@/lib/gateway-openapi";
import type { components } from "@/lib/schema/panopticon-api";

export type InferenceRequest = components["schemas"]["InferenceRequest"];

export function useAiInference() {
  return useMutation({
    mutationFn: async (body: InferenceRequest) => {
      const { data, error, response } = await aiServiceClient().POST(
        "/api/v1/ai/inference",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`inference: ${response.status}`);
      return data;
    },
    onError: (e: Error) => toast.error(e.message || "Inference failed"),
  });
}
