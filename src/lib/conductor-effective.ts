export const effectiveTiers = ['cheap', 'frontier'] as const;
export const effectiveLimits = ['max_output_tokens', 'max_task_tokens', 'max_task_output_tokens', 'context_window_tokens'] as const;
export const routingClasses = ['parse', 'extract', 'index', 'classify', 'embed', 'summarize', 'status', 'plan', 'architecture', 'tradeoff', 'code', 'review'] as const;
const capabilities = ['chat', 'streaming', 'tools', 'structured_output', 'image', 'embeddings', 'ocr'];
type TierName = typeof effectiveTiers[number];
export type EffectiveTier = { model: string; recipe_sha256: string; required_capabilities?: string[]; locality?: '' | 'local' | 'remote' } & Record<typeof effectiveLimits[number], number>;
export type EffectiveConfiguration = { schema: 'hypermesh.conductor.effective.v1' | 'hypermesh.conductor.effective-policy.v1'; tiers: Partial<Record<TierName, EffectiveTier>>;
  conditional_alternatives?: { from_tier: TierName; to_tier: TierName; condition: "upstream-refusal" }[];
  routing?: { default_class: string; class_tiers: Record<string, TierName>; escalate_when_peak_tokens_above: Record<string, string> } };
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** An imported owner response is not a deployment capability assertion. */
export function parseEffectiveConfiguration(text: string): EffectiveConfiguration {
  const invalid = () => new Error('Expected a valid Conductor effective-configuration snapshot.');
  if (text.length > 65536 || new TextEncoder().encode(text).length > 65536) throw invalid();
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw invalid(); }
  if (!record(value)) throw invalid();
  const policy = value.schema === 'hypermesh.conductor.effective-policy.v1';
  if ((!policy && value.schema !== 'hypermesh.conductor.effective.v1') ||
      Object.keys(value).some(key => !(policy ? ['schema', 'tiers', 'routing', 'conditional_alternatives'] : ['schema', 'tiers']).includes(key)) || !record(value.tiers) ||
      Object.keys(value.tiers).some(key => !effectiveTiers.includes(key as typeof effectiveTiers[number]))) throw invalid();
  for (const row of Object.values(value.tiers)) {
    if (!record(row) || Object.keys(row).some(key => !['model', 'recipe_sha256', ...effectiveLimits, ...(policy ? ['required_capabilities', 'locality'] : [])].includes(key)) ||
        typeof row.model !== 'string' || !row.model.trim() || row.model.length > 1024 || /[\p{Cc}\p{Cf}]/u.test(row.model) ||
        typeof row.recipe_sha256 !== 'string' || !/^(?:[a-f0-9]{64})?$/.test(row.recipe_sha256) ||
        effectiveLimits.some(key => typeof row[key] !== 'number' || !Number.isInteger(row[key]) || row[key] < 0 || row[key] > 2147483647)) throw invalid();
    if (policy && (!['', 'local', 'remote'].includes(String(row.locality)) || typeof row.locality !== 'string' ||
        !Array.isArray(row.required_capabilities) || row.required_capabilities.length > 64 ||
        row.required_capabilities.some(name => typeof name !== 'string' || !capabilities.includes(name)))) throw invalid();
  }
  if (policy) {
    if (Object.hasOwn(value, 'conditional_alternatives')) {
      const alternatives = value.conditional_alternatives;
      const tiers = value.tiers;
      const sources = new Set<string>();
      if (!Array.isArray(alternatives) || alternatives.length > effectiveTiers.length) throw invalid();
      for (const row of alternatives) {
        if (!record(row) || Object.keys(row).length !== 3 || row.condition !== 'upstream-refusal' ||
            typeof row.from_tier !== 'string' || typeof row.to_tier !== 'string' ||
            !effectiveTiers.includes(row.from_tier as TierName) || !effectiveTiers.includes(row.to_tier as TierName) ||
            row.from_tier === row.to_tier || sources.has(row.from_tier) ||
            !Object.hasOwn(tiers, row.from_tier) || !Object.hasOwn(tiers, row.to_tier)) throw invalid();
        const from = tiers[row.from_tier] as EffectiveTier;
        const to = tiers[row.to_tier] as EffectiveTier;
        if (from.model === to.model ||
            (from.max_task_tokens > 0 && from.max_task_tokens !== to.max_task_tokens) ||
            (from.max_task_output_tokens > 0 && from.max_task_output_tokens !== to.max_task_output_tokens)) throw invalid();
        sources.add(row.from_tier);
      }
    }
    const route = value.routing;
    const known = (name: string) => routingClasses.includes(name as typeof routingClasses[number]);
    if (!record(route) || Object.keys(route).some(key => !['default_class', 'class_tiers', 'escalate_when_peak_tokens_above'].includes(key)) ||
        typeof route.default_class !== 'string' || !known(route.default_class) || !record(route.class_tiers) ||
        Object.keys(route.class_tiers).length !== routingClasses.length ||
        Object.entries(route.class_tiers).some(([name, tier]) => !known(name) || !effectiveTiers.includes(tier as TierName)) ||
        !record(route.escalate_when_peak_tokens_above) || Object.entries(route.escalate_when_peak_tokens_above).some(([name, limit]) =>
          !known(name) || typeof limit !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(limit) || (limit.length === 19 && limit > '9223372036854775807'))) throw invalid();
  }
  return value as EffectiveConfiguration;
}
