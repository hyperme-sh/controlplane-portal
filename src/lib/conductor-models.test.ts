import { expect, it } from 'vitest';
import { modelFeatures, parseConductorModels } from './conductor-models';
const row = { model: 'model', runtime_revision: 'runtime', protocol: 'openai-compatible', local: true, configured_context_window_tokens: 4096,
  features: Object.fromEntries(modelFeatures.map(name => [name, name === 'chat' ? 'verified' : 'unknown'])) };
const catalog = { schema: 'hypermesh.conductor.models.v1', tiers: { cheap: row } };
it('accepts bounded exact owner records and an empty discovery result', () => {
  expect(parseConductorModels(JSON.stringify(catalog))).toEqual(catalog);
  expect(parseConductorModels(JSON.stringify({ ...catalog, tiers: {} })).tiers).toEqual({});
});
it('rejects misleading states, omitted fields, private fields and out-of-range limits', () => {
  for (const change of [{ model: '' }, { runtime_revision: '\u202ehidden' }, { protocol: undefined }, { endpoint: 'https://private' }, { local: 'true' },
    { configured_context_window_tokens: 2147483648 }, { configured_context_window_tokens: -1 }, { features: { chat: 'verified' } },
    { features: { ...row.features, tools: 'assumed' } }, { features: { ...row.features, invented: 'verified' } }]) {
    expect(() => parseConductorModels(JSON.stringify({ ...catalog, tiers: { cheap: { ...row, ...change } } }))).toThrow();
  }
  expect(() => parseConductorModels(JSON.stringify({ ...catalog, tiers: { unknown: row } }))).toThrow();
  expect(() => parseConductorModels(' '.repeat(65537))).toThrow();
});
