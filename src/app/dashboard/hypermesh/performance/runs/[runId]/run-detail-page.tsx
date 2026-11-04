"use client";

import Link from "next/link";

import {
  PathBHostHold,
  PathBRunDetail,
} from "@/app/dashboard/hypermesh/components/path-b-panels";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { useHypermeshPathBRun } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function PathBRunDetailPage({ runId }: { runId: string }) {
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const run = useHypermeshPathBRun(runId, canHost);

  return (
    <div className="space-y-6">
      <header>
        <p className="hm-signal text-xs uppercase tracking-widest">
          Host certification
        </p>
        <h1>Run</h1>
        <p className="mt-1">
          <Link href="/dashboard/hypermesh/performance">Back to performance</Link>
        </p>
      </header>
      {!canHost ? (
        <section className="hm-panel">
          <PathBHostHold />
        </section>
      ) : (
        <section className="hm-panel" aria-labelledby="hm-run-fields">
          <h2 id="hm-run-fields">Returned fields</h2>
          {run.isPending ? (
            <p className="hm-muted text-sm">Loading AGX bench run</p>
          ) : run.data ? (
            <PathBRunDetail run={run.data} />
          ) : (
            <p className="hm-muted text-sm">AGX bench run not found.</p>
          )}
        </section>
      )}
    </div>
  );
}
