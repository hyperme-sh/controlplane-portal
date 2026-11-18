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

it('accepts the policy view without widening the old contract', () => {
  const classes = ['parse', 'extract', 'index', 'classify', 'embed', 'summarize', 'status', 'plan', 'architecture', 'tradeoff', 'code', 'review'];
  const policy = { schema: 'hypermesh.conductor.effective-policy.v1', tiers: { cheap: { ...tier, locality: 'local', required_capabilities: ['tools'] } }, routing: {
    default_class: 'parse', class_tiers: Object.fromEntries(classes.map(name => [name, 'cheap'])), escalate_when_peak_tokens_above: { code: '9223372036854775807' },
  } };
  expect(parseEffectiveConfiguration(JSON.stringify(policy))).toEqual(policy);
  expect(() => parseEffectiveConfiguration(JSON.stringify({ ...policy, schema: snapshot.schema }))).toThrow();
  for (const routing of [undefined, { ...policy.routing, extra: true }, { ...policy.routing, default_class: 'invented' },
    { ...policy.routing, class_tiers: { parse: 'cheap' } }, { ...policy.routing, class_tiers: { ...policy.routing.class_tiers, code: 'other' } },
    ...[-1, '01', '1.5', '9223372036854775808', 12, 'private-string'].map(limit => ({ ...policy.routing, escalate_when_peak_tokens_above: { code: limit } })),
    { ...policy.routing, escalate_when_peak_tokens_above: { invented: '12' } }]) {
    expect(() => parseEffectiveConfiguration(JSON.stringify({ ...policy, routing }))).toThrow();
  }
  for (const change of [{ locality: undefined }, { locality: 'nearby' }, { required_capabilities: undefined }, { required_capabilities: ['invented'] }, { required_capabilities: Array(65).fill('tools') }]) {
    expect(() => parseEffectiveConfiguration(JSON.stringify({ ...policy, tiers: { cheap: { ...policy.tiers.cheap, ...change } } }))).toThrow();
  }
});

it('accepts only conditional fallbacks between displayed distinct models with preserved task limits', () => {
  const classes = ['parse', 'extract', 'index', 'classify', 'embed', 'summarize', 'status', 'plan', 'architecture', 'tradeoff', 'code', 'review'];
  const cheap = { ...tier, locality: 'local', required_capabilities: [], max_task_output_tokens: 20 };
  const frontier = { ...cheap, model: 'other-model' };
  const alternative = { from_tier: 'cheap', to_tier: 'frontier', condition: 'upstream-refusal' };
  const policy = { schema: 'hypermesh.conductor.effective-policy.v1', tiers: { cheap, frontier },
    routing: { default_class: 'parse', class_tiers: Object.fromEntries(classes.map(name => [name, 'cheap'])), escalate_when_peak_tokens_above: {} },
    conditional_alternatives: [alternative] };
  expect(parseEffectiveConfiguration(JSON.stringify(policy))).toEqual(policy);
  for (const invalid of [
    { ...policy, conditional_alternatives: [alternative, alternative] },
    { ...policy, conditional_alternatives: [{ ...alternative, condition: 'always' }] },
    { ...policy, tiers: { cheap } },
    { ...policy, tiers: { cheap, frontier: { ...frontier, model: cheap.model } } },
    { ...policy, tiers: { cheap, frontier: { ...frontier, max_task_output_tokens: 21 } } },
  ]) expect(() => parseEffectiveConfiguration(JSON.stringify(invalid))).toThrow();
});
