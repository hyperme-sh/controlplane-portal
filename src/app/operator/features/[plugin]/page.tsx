"use client";

import { useParams } from "next/navigation";

import { OperatorRoute } from "@/app/operator/operator-route";

export default function OperatorPluginPage() {
  const params = useParams<{ plugin: string }>();
  const pluginId = decodeURIComponent(params.plugin ?? "");
  return <OperatorRoute screen="plugin" pluginId={pluginId} />;
}
