"use client";

import { useMutation } from "@tanstack/react-query";

import { downloadJson } from "@/app/dashboard/hypermesh/aiuditor/export-json";
import { hypermeshFetch } from "@/lib/portal-fetch";

export type AiuditorGrantExport = {
  tenant_id: string;
  exported_at: string;
  contracts: Record<string, unknown>[];
  violations: Record<string, unknown>[];
  approvals: Record<string, unknown>[];
};

export function useExportGrants() {
  return useMutation({
    mutationFn: async () => {
      const data = await hypermeshFetch<AiuditorGrantExport>(
        "/api/v1/aiuditor/export"
      );
      downloadJson("aiuditor-grants.json", data);
      return data;
    },
  });
}
