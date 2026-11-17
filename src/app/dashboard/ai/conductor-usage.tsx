"use client";
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useTenantSession } from '@/components/tenant-session-context';
import { publicSetting } from '@/lib/public-runtime-config';
import { readTaskUsage } from '@/lib/conductor-usage-client';
import { taskUuid, type TaskUsage } from '@/lib/conductor-usage';

export function ConductorUsage() {
  const tenant = useTenantSession();
  const [task, setTask] = useState('');
  const [result, setResult] = useState<{ key: string; usage: TaskUsage } | null>(null);
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const generation = useRef(0), pending = useRef<AbortController | null>(null);
  const key = JSON.stringify([task, tenant.accessToken, tenant.tokenKind, tenant.switching, tenant.switchError]);
  const current = useRef(key); current.current = key;
  useEffect(() => {
    const invalidate = () => { generation.current++; pending.current?.abort(); };
    invalidate(); setResult(null); setMessage(''); setBusy(false);
    return invalidate;
  }, [key]);
  useEffect(() => { setTask(''); }, [tenant.accessToken, tenant.tokenKind, tenant.switching]);
  async function read() {
    const version = ++generation.current, controller = new AbortController(), requestedKey = key;
    pending.current?.abort(); pending.current = controller;
    setResult(null); setMessage(''); setBusy(true);
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const usage = await readTaskUsage(task, controller.signal);
      if (version === generation.current && current.current === requestedKey && !controller.signal.aborted) setResult({ key: requestedKey, usage });
    } catch {
      if (version === generation.current && current.current === requestedKey) setMessage('Task usage is unavailable for this account and organization.');
    } finally { clearTimeout(timer); if (version === generation.current) setBusy(false); }
  }
  if (publicSetting('NEXT_PUBLIC_CONDUCTOR_USAGE_ENABLED') !== 'true') return null;
  const usage = result?.key === key ? result.usage : null;
  const disabled = busy || !taskUuid.safeParse(task).success || tenant.tokenKind !== 'tenant_session' || !tenant.accessToken || tenant.switching || !!tenant.switchError;
  const rows = usage ? [
    ['Measured input tokens', usage.measured_input_tokens], ['Measured output tokens', usage.measured_output_tokens], ['Measured attempts', usage.measured_attempts],
    ['Held input tokens', usage.held_input_tokens ?? 'Unknown'], ['Held output tokens', usage.held_output_tokens], ['Held attempts', usage.held_attempts],
    ['Task output limit', usage.output_limit ?? 'No configured limit'], ['Task total limit', usage.total_limit ?? 'No configured limit'],
    ['Remaining output tokens', usage.remaining_output_tokens ?? 'No configured limit'], ['Remaining total tokens', usage.remaining_total_tokens ?? 'No configured limit'],
  ] : [];
  return <section aria-label="Actual task usage" className="space-y-3 border rounded p-4">
    <h3 className="font-medium">Actual task usage</h3>
    <label>Task ID<input className="block border rounded p-2" value={task} maxLength={36} onChange={e => setTask(e.target.value)} /></label>
    <Button type="button" disabled={disabled} onClick={read}>{busy ? 'Reading usage…' : 'Read task usage'}</Button>
    <p>Measured counts are completed provider usage. Held tokens are pending reservations, including unknown outcomes. Remaining allowance includes both and can change before the next request.</p>
    {message && <p role="status">{message}</p>}
    {usage && <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
  </section>;
}
