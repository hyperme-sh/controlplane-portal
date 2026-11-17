import { z } from 'zod';
const fields = ['recipe', 'tier-selection', 'task-total-limit', 'task-output-limit', 'cheap-model', 'cheap-output', 'cheap-context', 'cheap-capabilities', 'frontier-model', 'frontier-output', 'frontier-context', 'frontier-capabilities'] as const;
const result = z.discriminatedUnion('valid', [
  z.object({ schema: z.literal('hypermesh.conductor.recipe-validation.v1'), valid: z.literal(true), field: z.literal('') }).strict(),
  z.object({ schema: z.literal('hypermesh.conductor.recipe-validation.v1'), valid: z.literal(false), field: z.enum(fields) }).strict(),
]);
export type RecipeValidation = z.infer<typeof result>;
export function parseRecipeValidation(text: string): RecipeValidation {
  if (text.length > 4096) throw Error('Invalid recipe validation response.');
  return result.parse(JSON.parse(text));
}
export function validationMessage(field: string): string {
  if (field === 'tier-selection') return 'The selected tiers do not match the assigned Conductor configuration.';
  if (field.endsWith('-model')) return 'Use the model configured for this tier on the assigned Conductor.';
  if (field.endsWith('-capabilities')) return 'The assigned Conductor cannot verify all required capabilities for this tier.';
  if (field.endsWith('-context') || field === 'task-total-limit') return 'This limit requires a positive 32-bit value and a configured vllm input counter.';
  if (field.endsWith('-output') || field === 'task-output-limit') return 'Use a positive 32-bit output limit.';
  return 'The assigned Conductor rejected this recipe document.';
}
