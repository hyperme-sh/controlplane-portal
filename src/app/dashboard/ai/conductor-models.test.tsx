import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TenantSessionProvider, type TenantSessionValue } from '@/components/tenant-session-context';
import { readAssignedModels } from '@/lib/conductor-client';
import { modelFeatures, type ConductorModels as Catalog } from '@/lib/conductor-models';
import { ConductorModels } from './conductor-models';
import { ConductorRecipe } from './conductor-recipe';
vi.mock('@/lib/conductor-client', () => ({ readAssignedModels: vi.fn(), readAssignedConductor: vi.fn() }));
const tenant: TenantSessionValue = { tokenKind: 'tenant_session', accessToken: 'token', switching: false, switchError: null };
const catalog: Catalog = { schema: 'hypermesh.conductor.models.v1', tiers: { cheap: {
  model: 'assigned-model', runtime_revision: 'runtime-1', protocol: 'openai-compatible', local: true, configured_context_window_tokens: 4096,
  features: Object.fromEntries(modelFeatures.map(name => [name, name === 'chat' ? 'verified' : name === 'ocr' ? 'unsupported' : 'unknown'])) as NonNullable<Catalog['tiers']['cheap']>['features'],
} } };
const onSelect = vi.fn();
function view(session = tenant, required: string[] = []) { return <TenantSessionProvider value={session}><ConductorModels required={{ cheap: required, frontier: [] }} onSelect={onSelect}/></TenantSessionProvider>; }
beforeEach(() => { vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED', 'true'); vi.mocked(readAssignedModels).mockResolvedValue(catalog); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.clearAllMocks(); });
it('is hidden by default and requires reactive tenant authority', () => {
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED', ''); const page = render(view());
  expect(screen.queryByRole('button')).toBeNull(); expect(readAssignedModels).not.toHaveBeenCalled();
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED', 'true'); page.rerender(view({ ...tenant, tokenKind: 'oidc' }));
  expect(screen.getByRole('button', { name: 'Read assigned models' })).toBeDisabled();
});
it('shows exact states and permits only matching verified draft requirements', async () => {
  const page = render(view()); expect(readAssignedModels).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Read assigned models' }));
  await screen.findByText('chat: verified'); expect(screen.getByText('tools: unknown')).toBeVisible(); expect(screen.getByText('ocr: unsupported')).toBeVisible();
  expect(screen.getByText('4,096')).toBeVisible(); expect(screen.getByText(/No valid capability record for the frontier/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Use cheap model in draft' })); expect(onSelect).toHaveBeenCalledWith('cheap', 'assigned-model');
  page.rerender(view(tenant, ['tools'])); expect(screen.getByRole('button', { name: 'Use cheap model in draft' })).toBeDisabled();
});
it('selects only the matching draft model and preserves token edits', async () => {
  render(<TenantSessionProvider value={tenant}><ConductorRecipe /></TenantSessionProvider>);
  const group = within(screen.getByRole('group', { name: 'cheap tier' }));
  const inputs = group.getAllByRole('spinbutton'); fireEvent.change(inputs[0], { target: { value: '333' } });
  fireEvent.click(screen.getByRole('button', { name: 'Read assigned models' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Use cheap model in draft' }));
  expect(group.getByLabelText('Model ID')).toHaveValue('assigned-model'); expect(inputs[0]).toHaveValue(333);
  expect(within(screen.getByRole('group', { name: 'frontier tier' })).getByLabelText('Model ID')).toHaveValue('');
});
it('discards records and pending results when authority changes', async () => {
  const page = render(view()); fireEvent.click(screen.getByRole('button', { name: 'Read assigned models' }));
  await screen.findByText('chat: verified'); page.rerender(view({ ...tenant, accessToken: 'renewed' }));
  expect(screen.queryByText('chat: verified')).toBeNull();
  let finish!: (value: Catalog) => void;
  vi.mocked(readAssignedModels).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: 'Read assigned models' }));
  const signal = vi.mocked(readAssignedModels).mock.calls.at(-1)![0];
  page.rerender(view({ ...tenant, switching: true, accessToken: null }));
  expect(signal.aborted).toBe(true); await act(async () => finish(catalog));
  expect(screen.queryByText('chat: verified')).toBeNull();
});
it('removes old model choices on failed refresh without exposing raw errors', async () => {
  render(view()); fireEvent.click(screen.getByRole('button', { name: 'Read assigned models' })); await screen.findByText('chat: verified');
  vi.mocked(readAssignedModels).mockRejectedValue(Error('private-server-token'));
  fireEvent.click(screen.getByRole('button', { name: 'Read assigned models' }));
  expect(await screen.findByRole('alert')).not.toHaveTextContent('private-server-token'); expect(screen.queryByText('chat: verified')).toBeNull();
});
it('includes a selected omitted tier in export without enabling the other tier or losing limits', async () => {
  const download = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL(blob: Blob) { download(blob); return 'blob:test'; }
    static revokeObjectURL() {}
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  try {
    render(<TenantSessionProvider value={tenant}><ConductorRecipe /></TenantSessionProvider>);
    const cheap = within(screen.getByRole('group', { name: 'cheap tier' }));
    fireEvent.change(cheap.getByLabelText('Maximum output tokens'), { target: { value: '333' } });
    fireEvent.click(screen.getByLabelText('Include cheap tier'));
    fireEvent.click(screen.getByLabelText('Include frontier tier'));
    expect(cheap.getByLabelText('Model ID')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Read assigned models' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use cheap model in draft' }));
    expect(screen.getByLabelText('Include cheap tier')).toBeChecked();
    expect(screen.getByLabelText('Include frontier tier')).not.toBeChecked();
    expect(cheap.getByLabelText('Model ID')).toBeEnabled();
    fireEvent.click(screen.getByText('Download recipe'));
    expect(download).toHaveBeenCalledOnce();
    const text = await new Promise<string>(resolve => {
      const reader = new FileReader(); reader.onload = () => resolve(String(reader.result));
      reader.readAsText(download.mock.lastCall![0]);
    });
    const exported = JSON.parse(text);
    expect(exported.cheap).toMatchObject({ model: 'assigned-model', max_output_tokens: 333 });
    expect(exported.frontier).toBeUndefined();
  } finally { click.mockRestore(); vi.unstubAllGlobals(); }
});
