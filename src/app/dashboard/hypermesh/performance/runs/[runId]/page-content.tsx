"use client";

import { useParams } from "next/navigation";

import { PathBRunDetailPage } from "./run-detail-page";

export default function Page() {
  const params = useParams<{ runId: string }>();
  return <PathBRunDetailPage runId={String(params.runId ?? "")} />;
}
