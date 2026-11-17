import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConductorEffective } from './conductor-effective';
import { ConductorRecipe } from './conductor-recipe';
import { TenantSessionProvider, type TenantSessionValue } from '@/components/tenant-session-context';
import { readAssignedConductor } from '@/lib/conductor-client';
vi.mock('@/lib/conductor-client', () => ({ readAssignedConductor: vi.fn() }));
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.mocked(readAssignedConductor).mockReset(); });
function document(model = 'runtime-model') { return JSON.stringify({ schema: 'hypermesh.conductor.effective.v1', tiers: { cheap: {
  model, recipe_sha256: 'a'.repeat(64), max_output_tokens: 128, max_task_tokens: 0, max_task_output_tokens: 0, context_window_tokens: 4096,
} } }); }
function load(text: () => Promise<string>, size = 100) {
  fireEvent.change(screen.getByLabelText('Load configuration snapshot'), { target: { files: [{ size, text }] } });
}
it('shows configured values without changing recipe edits or making a network request', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch');
  try {
    render(<ConductorRecipe />);
    const model = within(screen.getByRole('group', { name: 'cheap tier' })).getByLabelText('Model ID');
    fireEvent.change(model, { target: { value: 'unsaved-model' } });
    load(async () => document());
    await screen.findByText('runtime-model');
    expect(model).toHaveValue('unsaved-model');
    expect(screen.getByText('4,096')).toBeVisible();
    expect(screen.getAllByText('Not set in recipe')).toHaveLength(2);
    expect(screen.getByText('Not configured in this snapshot.')).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  } finally { fetch.mockRestore(); }
});
it('preserves a loaded snapshot on rejection and never displays raw failure text', async () => {
  render(<ConductorEffective />);
  load(async () => document()); await screen.findByText('runtime-model');
  const text = vi.fn(async () => document('oversized'));
  load(text, 65537); await screen.findByRole('alert'); expect(text).not.toHaveBeenCalled();
  load(async () => { throw Error('secret-file-path'); });
  await waitFor(() => expect(screen.getByRole('alert')).not.toHaveTextContent('secret-file-path'));
  expect(screen.getByText('runtime-model')).toBeVisible();
});
it('ignores older successful and failed imports after a newer import', async () => {
  render(<ConductorEffective />);
  let finish!: (value: string) => void;
  load(() => new Promise(resolve => { finish = resolve; }));
  load(async () => document('new')); await screen.findByText('new');
  await act(async () => finish(document('old')));
  expect(screen.queryByText('old')).toBeNull();
  let fail!: (reason: Error) => void;
  load(() => new Promise((_, reject) => { fail = reject; }));
  load(async () => document('newest')); await screen.findByText('newest');
  await act(async () => fail(Error('old failure')));
  expect(screen.queryByRole('alert')).toBeNull();
});
it('clear and scope unmount discard pending imports', async () => {
  const view = render(<ConductorEffective key="tenant-a" />);
  let finish!: (value: string) => void;
  load(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByText('Clear configuration snapshot'));
  await act(async () => finish(document('cleared')));
  expect(screen.queryByText('cleared')).toBeNull();
  load(() => new Promise(resolve => { finish = resolve; }));
  view.rerender(<ConductorEffective key="tenant-b" />);
  await act(async () => finish(document('previous-tenant')));
  expect(screen.queryByText('previous-tenant')).toBeNull();
});

it('displays routing thresholds and requirements without claiming a configured target exists', async () => {
  render(<ConductorEffective />);
  const value = JSON.parse(document());
  value.schema = 'hypermesh.conductor.effective-policy.v1';
  Object.assign(value.tiers.cheap, { locality: '', required_capabilities: ['tools', 'streaming'] });
  const classes = ['parse', 'extract', 'index', 'classify', 'embed', 'summarize', 'status', 'plan', 'architecture', 'tradeoff', 'code', 'review'];
  value.routing = { default_class: 'parse', class_tiers: Object.fromEntries(classes.map(name => [name, name === 'code' ? 'frontier' : 'cheap'])), escalate_when_peak_tokens_above: { parse: '0' } };
  load(async () => JSON.stringify(value));
  await screen.findByRole('region', { name: 'Snapshot routing rules' });
  expect(screen.getByText('Unspecified')).toBeVisible();
  expect(screen.getByText('tools, streaming')).toBeVisible();
  expect(screen.getByText('frontier (not configured)')).toBeVisible();
  expect(screen.getByText('Above 0 estimated peak tokens (frontier not configured)')).toBeVisible();
  expect(screen.getByText(/not verified model capabilities/)).toBeVisible();
  load(async () => document());
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Snapshot routing rules' })).toBeNull());
  expect(screen.getByText(/does not include routing rules/)).toBeVisible();
});

const tenantSession: TenantSessionValue = { accessToken: 'tenant-session', tokenKind: 'tenant_session', switching: false, switchError: null };
function assignedView(session = tenantSession) {
  return <TenantSessionProvider value={session}><ConductorEffective /></TenantSessionProvider>;
}
it('defaults the assigned read off and never reads automatically', () => {
  render(assignedView());
  expect(screen.queryByRole('button', { name: 'Read assigned Conductor' })).toBeNull();
  expect(readAssignedConductor).not.toHaveBeenCalled();
});
it('requires an explicit click and reactive tenant authority', async () => {
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED', 'true');
  const view = render(assignedView({ ...tenantSession, tokenKind: 'oidc' }));
  expect(screen.getByRole('button', { name: 'Read assigned Conductor' })).toBeDisabled();
  view.rerender(assignedView());
  expect(readAssignedConductor).not.toHaveBeenCalled();
  vi.mocked(readAssignedConductor).mockResolvedValue(JSON.parse(document()));
  fireEvent.click(screen.getByRole('button', { name: 'Read assigned Conductor' }));
  await screen.findByText('runtime-model');
  expect(screen.getByRole('status')).toHaveTextContent('assigned Conductor');
  view.rerender(assignedView({ ...tenantSession, accessToken: 'renewed' }));
  expect(screen.queryByText('runtime-model')).toBeNull();
});
it('preserves recipe edits and imported data on read refusal', async () => {
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED', 'true');
  render(<TenantSessionProvider value={tenantSession}><ConductorRecipe /></TenantSessionProvider>);
  const model = within(screen.getByRole('group', { name: 'cheap tier' })).getByLabelText('Model ID');
  fireEvent.change(model, { target: { value: 'unsaved-model' } });
  load(async () => document()); await screen.findByText('runtime-model');
  vi.mocked(readAssignedConductor).mockRejectedValue(Error('private-failure'));
  fireEvent.click(screen.getByRole('button', { name: 'Read assigned Conductor' }));
  expect(await screen.findByRole('alert')).not.toHaveTextContent('private-failure');
  expect(screen.getByText('runtime-model')).toBeVisible(); expect(model).toHaveValue('unsaved-model');
});
it.each(['import', 'clear', 'authority'] as const)('discards and aborts a pending assigned read after %s', async action => {
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_READ_ENABLED', 'true');
  let finish!: (value: ReturnType<typeof JSON.parse>) => void;
  vi.mocked(readAssignedConductor).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const view = render(assignedView());
  fireEvent.click(screen.getByRole('button', { name: 'Read assigned Conductor' }));
  const signal = vi.mocked(readAssignedConductor).mock.calls[0][0];
  if (action === 'import') { load(async () => document('new-import')); await screen.findByText('new-import'); }
  if (action === 'clear') fireEvent.click(screen.getByText('Clear configuration snapshot'));
  if (action === 'authority') view.rerender(assignedView({ ...tenantSession, accessToken: null, switching: true }));
  expect(signal.aborted).toBe(true);
  await act(async () => finish(JSON.parse(document('stale-assigned'))));
  expect(screen.queryByText('stale-assigned')).toBeNull();
  if (action === 'import') expect(screen.getByText('new-import')).toBeVisible();
});
