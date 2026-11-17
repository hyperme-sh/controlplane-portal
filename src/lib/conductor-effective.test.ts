import { expect, it } from 'vitest';
import { effectiveLimits, parseEffectiveConfiguration } from './conductor-effective';
const tier = { model: 'configured-model', recipe_sha256: 'a'.repeat(64), max_output_tokens: 128, max_task_tokens: 0, max_task_output_tokens: 0, context_window_tokens: 4096 };
const snapshot = { schema: 'hypermesh.conductor.effective.v1', tiers: { cheap: tier } };
it('accepts the owner response including unset limits, absent tiers and no recipe', () => {
  expect(parseEffectiveConfiguration(JSON.stringify(snapshot))).toEqual(snapshot);
  expect(parseEffectiveConfiguration(JSON.stringify({ ...snapshot, tiers: {} })).tiers).toEqual({});
  expect(parseEffectiveConfiguration(JSON.stringify({ ...snapshot, tiers: { frontier: { ...tier, recipe_sha256: '' } } })).tiers.frontier?.recipe_sha256).toBe('');
});
it('rejects malformed documents, unknown properties and misleading revisions', () => {
  for (const value of [null, [], {}, { ...snapshot, secret: 'private' }, { ...snapshot, tiers: [] }, { ...snapshot, tiers: { other: tier } },
    ...[null, [], {}, { ...tier, token: 'secret' }, { ...tier, model: ' ' }, { ...tier, model: 'a\u202eb' }, { ...tier, model: 'x'.repeat(1025) }, { ...tier, recipe_sha256: 'main' }].map(cheap => ({ ...snapshot, tiers: { cheap } }))]) {
    expect(() => parseEffectiveConfiguration(JSON.stringify(value))).toThrow();
  }
  expect(() => parseEffectiveConfiguration('{private')).toThrow('Expected a valid');
});
it('requires all four limits to be nonnegative 32-bit integers', () => {
  for (const field of effectiveLimits) for (const value of [-1, 1.5, 2147483648, null, '12', undefined]) {
    expect(() => parseEffectiveConfiguration(JSON.stringify({ ...snapshot, tiers: { cheap: { ...tier, [field]: value } } }))).toThrow();
  }
});
it('bounds encoded input bytes as well as text length', () => {
  expect(() => parseEffectiveConfiguration(' '.repeat(65537))).toThrow();
  expect(() => parseEffectiveConfiguration(JSON.stringify({ ...snapshot, padding: '€'.repeat(22000) }))).toThrow();
});
