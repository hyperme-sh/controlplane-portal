import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
// Keep the route test independent of accounting network/query providers.
vi.mock('@/components/neutral-accounting-actions', () => ({ NeutralInference: () => <section aria-label="Inference action" /> }));
import Page from './page';
afterEach(cleanup);
it('exposes snapshot inspection and editable recipes on the active inference route', async () => {
  render(<Page />);
  expect(screen.getByRole('region', { name: 'Inference action' })).toBeVisible();
  const draft = within(screen.getByRole('group', { name: 'cheap tier' })).getByLabelText('Model ID');
  fireEvent.change(draft, { target: { value: 'draft-model' } });
  const text = JSON.stringify({ schema: 'hypermesh.conductor.effective.v1', tiers: { cheap: {
    model: 'active-model', recipe_sha256: '', max_output_tokens: 256, max_task_tokens: 0, max_task_output_tokens: 0, context_window_tokens: 0,
  } } });
  fireEvent.change(screen.getByLabelText('Load configuration snapshot'), { target: { files: [{ size: text.length, text: async () => text }] } });
  expect(await screen.findByText('active-model')).toBeVisible();
  expect(draft).toHaveValue('draft-model');
});
