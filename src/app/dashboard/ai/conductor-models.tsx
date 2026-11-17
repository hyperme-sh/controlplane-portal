"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTenantSession } from "@/components/tenant-session-context";
import { readAssignedModels } from "@/lib/conductor-client";
import { modelFeatures, type ConductorModels } from "@/lib/conductor-models";
import { publicSetting } from "@/lib/public-runtime-config";
type Tier = 'cheap' | 'frontier';
export function ConductorModels({ required, onSelect }: { required: Record<Tier, string[]>; onSelect: (tier: Tier, model: string) => void }) {
  const tenant = useTenantSession();
  const [catalog, setCatalog] = useState<ConductorModels | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1; active.current?.abort(); setCatalog(null); setError(''); setBusy(false);
    return () => { generation.current += 1; active.current?.abort(); };
  }, [tenant.accessToken, tenant.tokenKind, tenant.switching, tenant.switchError]);
  if (publicSetting('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED') !== 'true') return null;
  const authorized = tenant.tokenKind === 'tenant_session' && Boolean(tenant.accessToken) && !tenant.switching && !tenant.switchError;
  return <section aria-label="Assigned model capabilities" className="space-y-3 border-t pt-4">
    <h3 className="font-medium">Assigned model capabilities</h3>
    <p>Read the capability records used by your assigned Conductor. Selection updates only this draft. Runtime policy still validates every request.</p>
    <Button type="button" disabled={!authorized || busy} onClick={async () => {
      const version = ++generation.current; active.current?.abort();
      const controller = new AbortController(); active.current = controller;
      const timer = setTimeout(() => controller.abort(), 15000);
      setBusy(true); setError(''); setCatalog(null);
      try {
        const result = await readAssignedModels(controller.signal);
        if (version === generation.current && !controller.signal.aborted) setCatalog(result);
      } catch {
        if (version === generation.current) setError('Assigned model capabilities are unavailable. Your draft is unchanged.');
      } finally { clearTimeout(timer); if (version === generation.current) setBusy(false); }
    }}>{busy ? 'Reading model capabilities…' : 'Read assigned models'}</Button>
    {error && <p role="alert">{error}</p>}
    {catalog && authorized && (['cheap', 'frontier'] as const).map(tier => {
      const row = catalog.tiers[tier];
      if (!row) return <p key={tier}>No valid capability record for the {tier} tier.</p>;
      const selectable = ['chat', ...required[tier]].every(name => row.features[name as typeof modelFeatures[number]] === 'verified');
      return <section key={tier} aria-label={`${tier} model capabilities`} className="space-y-2">
        <h4>{tier}: {row.model}</h4>
        <dl><dt>Runtime revision</dt><dd>{row.runtime_revision}</dd><dt>Protocol</dt><dd>{row.protocol}</dd>
          <dt>Record locality</dt><dd>{row.local ? 'Local' : 'Remote'}</dd>
          <dt>Configured context limit</dt><dd>{row.configured_context_window_tokens ? row.configured_context_window_tokens.toLocaleString('en-US') : 'Not set'}</dd></dl>
        <ul>{modelFeatures.map(name => <li key={name}>{name}: {row.features[name]}</li>)}</ul>
        <Button type="button" disabled={!selectable} onClick={() => onSelect(tier, row.model)}>Use {tier} model in draft</Button>
        {!selectable && <p>Chat and all draft-required capabilities must be verified before selection.</p>}
      </section>;
    })}
    <p className="text-sm text-muted-foreground">This is a read-time record, not a new deployment check. The configured context limit is policy, not measured model capacity. No additional models or alternatives are implied.</p>
  </section>;
}
