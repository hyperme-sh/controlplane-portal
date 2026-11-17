import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TenantSessionProvider, type TenantSessionValue } from '@/components/tenant-session-context';
import { readTaskUsage } from '@/lib/conductor-usage-client';
import { ConductorUsage } from './conductor-usage';
vi.mock('@/lib/conductor-usage-client', () => ({ readTaskUsage: vi.fn() }));
const tenant: TenantSessionValue = { tokenKind: 'tenant_session', accessToken: 'token', switching: false, switchError: null };
const task = '00000000-0000-4000-8000-000000000004';
const usage = { measured_input_tokens: 2, measured_output_tokens: 3, measured_attempts: 1, held_input_tokens: null, held_output_tokens: 7, held_attempts: 1, output_limit: 8, total_limit: null, remaining_output_tokens: 0, remaining_total_tokens: null };
function view(session = tenant) { return <TenantSessionProvider value={session}><ConductorUsage /></TenantSessionProvider>; }
function start() { fireEvent.change(screen.getByLabelText('Task ID'), { target: { value: task } }); fireEvent.click(screen.getByRole('button')); }
beforeEach(() => { vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_USAGE_ENABLED', 'true'); vi.mocked(readTaskUsage).mockResolvedValue(usage); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllEnvs(); });
it('defaults off; reads explicitly and labels measured versus held counts', async () => {
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_USAGE_ENABLED', ''); const page = render(view()); expect(screen.queryByRole('button')).toBeNull();
  vi.stubEnv('NEXT_PUBLIC_CONDUCTOR_USAGE_ENABLED', 'true'); page.rerender(view());
  expect(screen.getByRole('button')).toBeDisabled(); expect(readTaskUsage).not.toHaveBeenCalled(); start();
  await screen.findByText('Measured input tokens'); expect(screen.getByText('Held input tokens')).toBeVisible(); expect(screen.getByText('Unknown')).toBeVisible();
  expect(screen.getByText('Remaining output tokens').nextElementSibling).toHaveTextContent('0');
  page.rerender(view({ ...tenant, accessToken: 'other' })); expect(screen.queryByText('Measured input tokens')).toBeNull(); expect(screen.getByLabelText('Task ID')).toHaveValue('');
});
it.each(['task', 'account', 'unmount'])('cancels and discards delayed reads on %s change', async kind => {
  let finish!: (value: typeof usage) => void;
  vi.mocked(readTaskUsage).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const page = render(view()); start(); const signal = vi.mocked(readTaskUsage).mock.calls[0][1];
  if (kind === 'task') fireEvent.change(screen.getByLabelText('Task ID'), { target: { value: task.replace(/4$/, '5') } });
  if (kind === 'account') page.rerender(view({ ...tenant, accessToken: 'new' }));
  if (kind === 'unmount') page.unmount();
  expect(signal.aborted).toBe(true); await act(async () => finish(usage)); expect(screen.queryByText('Measured input tokens')).toBeNull();
});
it('keeps failure details private and does not display failed reads as zero usage', async () => {
  vi.mocked(readTaskUsage).mockRejectedValue(Error('private upstream failure')); render(view()); start();
  expect(await screen.findByRole('status')).not.toHaveTextContent('private upstream failure'); expect(screen.queryByText('Measured input tokens')).toBeNull();
});
