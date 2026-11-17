"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTenantSession } from "@/components/tenant-session-context";
import { publicSetting } from "@/lib/public-runtime-config";
import { reloadAssignedConductor, type ReloadResult } from "@/lib/conductor-reload-client";

export function ConductorReload() {
  const tenant = useTenantSession();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReloadResult | null>(null);
  const generation = useRef(0);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    generation.current += 1; active.current?.abort(); active.current = null;
    setBusy(false); setResult(null);
    return () => { generation.current += 1; active.current?.abort(); };
  }, [tenant.accessToken, tenant.tokenKind, tenant.switching, tenant.switchError]);
  if (publicSetting("NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED") !== "true") return null;
  return <section aria-label="Reload assigned Conductor" className="space-y-3 border rounded p-4">
    <h2 className="font-medium">Reload server recipe</h2>
    <p>Reload the recipe file already configured on your assigned Conductor. This does not upload or save your editor draft. Reload permission is separate from read access.</p>
    <Button type="button" disabled={busy || tenant.tokenKind !== "tenant_session" || !tenant.accessToken || tenant.switching || !!tenant.switchError}
      onClick={async () => {
        if (active.current) return;
        const version = ++generation.current, controller = new AbortController();
        active.current = controller; setBusy(true); setResult(null);
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const outcome = await reloadAssignedConductor(controller.signal);
          if (version === generation.current) setResult(outcome);
        } catch {
          if (version === generation.current) setResult({ outcome: "unknown" });
        } finally {
          clearTimeout(timer);
          if (version === generation.current) { active.current = null; setBusy(false); }
        }
      }}>{busy ? "Reloading server recipe…" : "Reload server recipe"}</Button>
    {result?.outcome === "reloaded" && <div role="status">
      <p>Conductor reloaded its server recipe. Active revisions at response time:</p>
      {(["cheap", "frontier"] as const).map(tier => <p key={tier} className="break-all">{tier}: {result.configuration.tiers[tier]?.recipe_sha256 || "No recipe revision reported"}</p>)}
      <p>Your local draft is unchanged. Refresh the assigned configuration or model view to inspect the new settings.</p>
    </div>}
    {result && result.outcome !== "reloaded" && <p role="alert">{result.outcome === "rejected"
      ? "Conductor rejected the file; the previous revision was retained. Your local draft is unchanged."
      : result.outcome === "unavailable"
        ? "Reload is unavailable for this organization or assignment. Your local draft is unchanged."
        : "Reload outcome is unknown. It may have completed. Read the assigned configuration before another reload."}</p>}
  </section>;
}
