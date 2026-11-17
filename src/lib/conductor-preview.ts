import { parseRecipeValidation, type RecipeValidation } from "./conductor-validation";
import { z } from 'zod';
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const preview = z.object({
  schema: z.literal('hypermesh.conductor.recipe-preview.v1'), scope: z.literal('new-task-before-review'), admitted: z.literal(false),
  recipe_sha256: z.string().regex(/^[a-f0-9]{64}$/), tier: z.enum(['cheap', 'frontier']),
  counted_input_tokens: count, candidates: count.min(1), input_reservation_tokens: count, output_reservation_tokens: count.min(1),
  effective_context_window_tokens: count.min(1), context_headroom_tokens: count,
  remaining_task_tokens: count.nullable(), remaining_task_output_tokens: count.nullable(),
}).strict().refine(v => v.input_reservation_tokens === v.counted_input_tokens * v.candidates &&
  v.output_reservation_tokens % v.candidates === 0 && v.context_headroom_tokens === v.effective_context_window_tokens - v.counted_input_tokens - v.output_reservation_tokens / v.candidates);
export type RecipePreview = z.infer<typeof preview>;
export function parseRecipePreview(text: string): RecipePreview {
  if (text.length > 4096) throw Error('Invalid preview response.');
  return preview.parse(JSON.parse(text));
}

export type PreviewOutcome = RecipePreview | Extract<RecipeValidation, { valid: false }>;
export function parsePreviewOutcome(text: string): PreviewOutcome {
  if (text.length > 4096) throw Error('Invalid preview response.');
  if (JSON.parse(text)?.schema === 'hypermesh.conductor.recipe-validation.v1') {
    const result = parseRecipeValidation(text);
    if (result.valid) throw Error('Preview did not return token counts.');
    return result;
  }
  return parseRecipePreview(text);
}
