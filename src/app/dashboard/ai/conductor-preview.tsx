"use client";
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useTenantSession } from '@/components/tenant-session-context';
import { publicSetting } from '@/lib/public-runtime-config';
import { previewAssignedRecipe } from '@/lib/conductor-client';
import { validationMessage } from '@/lib/conductor-validation';
import type { RecipePreview } from '@/lib/conductor-preview';

export function ConductorPreview({ getDraft, revision, onReject }: { getDraft: () => string; revision: number; onReject?: (field: string) => void }) {
  const tenant = useTenantSession();
  const [text, setText] = useState(''), [tier, setTier] = useState<'cheap' | 'frontier'>('cheap');
  const [result, setResult] = useState<RecipePreview | null>(null), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const generation = useRef(0), pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const invalidate = () => { generation.current++; pending.current?.abort(); };
    invalidate(); setResult(null); setMessage(''); setBusy(false);
    return invalidate;
  }, [revision, text, tier, tenant.accessToken, tenant.tokenKind, tenant.switching, tenant.switchError]);
  useEffect(() => { setText(''); }, [tenant.accessToken, tenant.tokenKind, tenant.switching]);
  async function preview() {
    const version = ++generation.current, controller = new AbortController();
    pending.current?.abort(); pending.current = controller;
    setResult(null); setMessage(''); setBusy(true);
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      let recipe: string;
      try { recipe = getDraft(); } catch { setMessage('Correct the recipe fields before previewing.'); return; }
      if (!Object.hasOwn(JSON.parse(recipe), tier)) { setMessage('Include the selected tier before previewing.'); return; }
      const value = await previewAssignedRecipe(controller.signal, recipe, tier, text);
      if (version === generation.current && !controller.signal.aborted) {
        if (value.schema === 'hypermesh.conductor.recipe-validation.v1') {
          onReject?.(value.field); setMessage(validationMessage(value.field));
        } else setResult(value);
      }
    } catch {
      if (version === generation.current) setMessage('Preview unavailable or refused. Check the selected model, context window and token limits. Your draft is unchanged.');
    } finally { clearTimeout(timer); if (version === generation.current) setBusy(false); }
  }
  if (publicSetting('NEXT_PUBLIC_CONDUCTOR_PREVIEW_ENABLED') !== 'true') return null;
  const disabled = busy || !text.trim() || tenant.tokenKind !== 'tenant_session' || !tenant.accessToken || tenant.switching || !!tenant.switchError;
  return <section aria-label="New-task allowance preview" className="space-y-3 border rounded p-4">
    <h3 className="font-medium">New-task allowance preview</h3>
    <p>Preview sends this text to the assigned Conductor tokenizer. It does not generate a response, save or activate the recipe.</p>
    <label>Preview tier <select value={tier} onChange={e => setTier(e.target.value as 'cheap' | 'frontier')}><option value="cheap">cheap</option><option value="frontier">frontier</option></select></label>
    <label className="block">Text to preview<textarea className="block w-full border rounded p-2" maxLength={32768} value={text} onChange={e => setText(e.target.value)} /></label>
    <Button type="button" disabled={disabled} onClick={preview}>{busy ? 'Counting input…' : 'Preview new-task allowance'}</Button>
    <p>Counts cover this text before retrieval, compaction or review changes. This is not admission, an existing-task balance or actual usage.</p>
    {message && <p role="status">{message}</p>}
    {result && <div role="status"><dl>
      <dt>Counted input tokens</dt><dd>{result.counted_input_tokens}</dd>
      <dt>Output allowance</dt><dd>{result.output_reservation_tokens}</dd>
      <dt>Effective context capacity</dt><dd>{result.effective_context_window_tokens}</dd>
      <dt>Context headroom after output allowance</dt><dd>{result.context_headroom_tokens}</dd>
      <dt>Remaining new-task tokens</dt><dd>{result.remaining_task_tokens ?? 'No configured task limit'}</dd>
      <dt>Remaining new-task output tokens</dt><dd>{result.remaining_task_output_tokens ?? 'No configured task limit'}</dd>
    </dl></div>}
  </section>;
}
