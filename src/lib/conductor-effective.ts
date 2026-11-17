export const effectiveTiers = ['cheap', 'frontier'] as const;
export const effectiveLimits = ['max_output_tokens', 'max_task_tokens', 'max_task_output_tokens', 'context_window_tokens'] as const;
export type EffectiveTier = { model: string; recipe_sha256: string } & Record<typeof effectiveLimits[number], number>;
export type EffectiveConfiguration = { schema: 'hypermesh.conductor.effective.v1'; tiers: Partial<Record<typeof effectiveTiers[number], EffectiveTier>> };
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** An imported owner response is not a deployment capability assertion. */
export function parseEffectiveConfiguration(text: string): EffectiveConfiguration {
  const invalid = () => new Error('Expected a valid Conductor effective-configuration snapshot.');
  if (text.length > 65536 || new TextEncoder().encode(text).length > 65536) throw invalid();
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw invalid(); }
  if (!record(value) || value.schema !== 'hypermesh.conductor.effective.v1' ||
      Object.keys(value).some(key => !['schema', 'tiers'].includes(key)) || !record(value.tiers) ||
      Object.keys(value.tiers).some(key => !effectiveTiers.includes(key as typeof effectiveTiers[number]))) throw invalid();
  for (const row of Object.values(value.tiers)) {
    if (!record(row) || Object.keys(row).some(key => !['model', 'recipe_sha256', ...effectiveLimits].includes(key)) ||
        typeof row.model !== 'string' || !row.model.trim() || row.model.length > 1024 || /[\p{Cc}\p{Cf}]/u.test(row.model) ||
        typeof row.recipe_sha256 !== 'string' || !/^(?:[a-f0-9]{64})?$/.test(row.recipe_sha256) ||
        effectiveLimits.some(key => typeof row[key] !== 'number' || !Number.isInteger(row[key]) || row[key] < 0 || row[key] > 2147483647)) throw invalid();
  }
  return value as EffectiveConfiguration;
}
