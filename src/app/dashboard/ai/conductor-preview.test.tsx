import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TenantSessionProvider, type TenantSessionValue } from '@/components/tenant-session-context';
import { previewAssignedRecipe } from '@/lib/conductor-client';
import type { RecipePreview } from '@/lib/conductor-preview';
import { ConductorRecipe } from './conductor-recipe';
import { ConductorPreview } from './conductor-preview';
vi.mock('@/lib/conductor-client', () => ({ previewAssignedRecipe: vi.fn(), readAssignedModels: vi.fn(), readAssignedConductor: vi.fn(), validateAssignedRecipe: vi.fn() }));
const tenant: TenantSessionValue = { tokenKind: 'tenant_session', accessToken: 'token', switching: false, switchError: null };
const result: RecipePreview = { schema: 'hypermesh.conductor.recipe-preview.v1', scope: 'new-task-before-review', admitted: false, recipe_sha256: 'a'.repeat(64), tier: 'cheap', counted_input_tokens: 10, candidates: 1, input_reservation_tokens: 10, output_reservation_tokens: 8, effective_context_window_tokens: 32, context_headroom_tokens: 14, remaining_task_tokens: 22, remaining_task_output_tokens: null };
const recipe = JSON.stringify({ cheap: { model: 'model' } });
function view(revision = 0, session = tenant, getDraft = () => recipe) { return <TenantSessionProvider value={session}><ConductorPreview revision={revision} getDraft={getDraft} /></TenantSessionProvider>; }
function start() { fireEvent.change(screen.getByLabelText('Text to preview'), { target: { value: 'private input' } }); fireEvent.click(screen.getByRole('button', { name: 'Preview new-task allowance' })); }
beforeEach(() => { vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_PREVIEW_ENABLED', 'true'); vi.mocked(previewAssignedRecipe).mockResolvedValue(result); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllEnvs(); });
it('defaults off and requires authority and explicit submission', async () => {
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_PREVIEW_ENABLED', ''); const page = render(view()); expect(screen.queryByRole('button')).toBeNull();
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_PREVIEW_ENABLED', 'true'); page.rerender(view());
  expect(screen.getByRole('button')).toBeDisabled(); expect(previewAssignedRecipe).not.toHaveBeenCalled();
  start(); await screen.findByText('Counted input tokens');
  expect(previewAssignedRecipe).toHaveBeenCalledWith(expect.any(AbortSignal), recipe, 'cheap', 'private input');
  expect(screen.getByText('No configured task limit')).toBeVisible();
  page.rerender(view(0, { ...tenant, tokenKind: 'oidc' })); expect(screen.queryByText('Counted input tokens')).toBeNull(); expect(screen.getByRole('button')).toBeDisabled();
  expect(screen.getByLabelText('Text to preview')).toHaveValue('');
});
it.each(['recipe', 'text', 'tier', 'authority', 'unmount'])('discards pending and displayed results after %s changes', async kind => {
  let finish!: (value: RecipePreview) => void;
  vi.mocked(previewAssignedRecipe).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const page = render(view()); start(); const signal = vi.mocked(previewAssignedRecipe).mock.calls[0][0];
  if (kind === 'recipe') page.rerender(view(1));
  if (kind === 'text') fireEvent.change(screen.getByLabelText('Text to preview'), { target: { value: 'edited' } });
  if (kind === 'tier') fireEvent.change(screen.getByLabelText('Preview tier'), { target: { value: 'frontier' } });
  if (kind === 'authority') page.rerender(view(0, { ...tenant, accessToken: 'new' }));
  if (kind === 'unmount') page.unmount();
  expect(signal.aborted).toBe(true); await act(async () => finish(result)); expect(screen.queryByText('Counted input tokens')).toBeNull();
});
it('clears completed results on recipe edits and keeps raw failures private', async () => {
  const page = render(view()); start(); await screen.findByText('Counted input tokens');
  page.rerender(view(1)); expect(screen.queryByText('Counted input tokens')).toBeNull();
  vi.mocked(previewAssignedRecipe).mockRejectedValue(Error('private-provider-secret'));
  fireEvent.click(screen.getByRole('button')); expect(await screen.findByRole('status')).not.toHaveTextContent('private-provider-secret');
  expect(screen.getByLabelText('Text to preview')).toHaveValue('private input');
});
it('refuses invalid drafts and omitted tiers before sending text', async () => {
  const page = render(view(0, tenant, () => { throw Error('invalid'); })); start(); await screen.findByText('Correct the recipe fields before previewing.');
  page.rerender(view(1, tenant, () => '{}')); fireEvent.click(screen.getByRole('button'));
  await screen.findByText('Include the selected tier before previewing.'); expect(previewAssignedRecipe).not.toHaveBeenCalled();
});

it('wires editor edits and a delayed file import to preview invalidation', async () => {
  render(<TenantSessionProvider value={tenant}><ConductorRecipe /></TenantSessionProvider>);
  const input = screen.getByLabelText('Load recipe file');
  const doc = JSON.stringify({ schema: 'hypermesh.conductor.recipe.v1', cheap: { model: 'model', max_output_tokens: 8, context_window_tokens: 32 } });
  await act(async () => { fireEvent.change(input, { target: { files: [{ size: doc.length, text: async () => doc }] } }); });
  start(); await screen.findByText('Counted input tokens');
  fireEvent.change(screen.getByLabelText(/Maximum combined tokens per task/), { target: { value: '40' } });
  expect(screen.queryByText('Counted input tokens')).toBeNull();
  let finishImport!: (text: string) => void;
  fireEvent.change(input, { target: { files: [{ size: doc.length, text: () => new Promise<string>(resolve => { finishImport = resolve; }) }] } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview new-task allowance' }));
  await screen.findByText('Counted input tokens');
  await act(async () => finishImport(doc));
  expect(screen.queryByText('Counted input tokens')).toBeNull();
});
it.each(['cheap-context', 'frontier-model'])('maps runtime %s refusal to an editable field and preserves draft input', async field => {
  vi.mocked(previewAssignedRecipe).mockResolvedValue({ schema: 'hypermesh.conductor.recipe-validation.v1', valid: false, field: field as 'cheap-context' | 'frontier-model' });
  render(<TenantSessionProvider value={tenant}><ConductorRecipe /></TenantSessionProvider>);
  const doc = JSON.stringify({ schema: 'hypermesh.conductor.recipe.v1', cheap: { model: 'model', max_output_tokens: 8, context_window_tokens: 32 } });
  await act(async () => fireEvent.change(screen.getByLabelText('Load recipe file'), { target: { files: [{ size: doc.length, text: async () => doc }] } }));
  start();
  const alert = await screen.findByRole('alert');
  const target = field === 'frontier-model' ? screen.getByRole('group', { name: 'Included tiers' }) : screen.getAllByLabelText(/Context window/)[0];
  expect(target).toHaveAttribute('aria-invalid', 'true');
  expect(target.getAttribute('aria-describedby')).toContain(alert.id);
  if (field === 'frontier-model') expect(alert).toHaveTextContent('requires the frontier tier');
  expect(screen.getByLabelText('Text to preview')).toHaveValue('private input');
  expect(screen.getAllByLabelText('Model ID')[0]).toHaveValue('model');
  expect(screen.queryByText('Counted input tokens')).toBeNull();
  fireEvent.change(screen.getAllByLabelText(/Context window/)[0], { target: { value: '64' } });
  expect(screen.queryByRole('alert')).toBeNull(); expect(screen.queryByRole('status')).toBeNull();
});
it('does not apply a late field refusal after recipe edits', async () => {
  const reject = vi.fn(); let finish!: (value: Awaited<ReturnType<typeof previewAssignedRecipe>>) => void;
  vi.mocked(previewAssignedRecipe).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const page = render(<TenantSessionProvider value={tenant}><ConductorPreview revision={0} getDraft={() => recipe} onReject={reject} /></TenantSessionProvider>);
  start(); page.rerender(<TenantSessionProvider value={tenant}><ConductorPreview revision={1} getDraft={() => recipe} onReject={reject} /></TenantSessionProvider>);
  await act(async () => finish({ schema: 'hypermesh.conductor.recipe-validation.v1', valid: false, field: 'cheap-context' }));
  expect(reject).not.toHaveBeenCalled(); expect(screen.queryByRole('status')).toBeNull();
});
