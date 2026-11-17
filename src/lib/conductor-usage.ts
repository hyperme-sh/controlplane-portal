import { z } from 'zod';
export const taskUuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/).refine(v => v !== '00000000-0000-0000-0000-000000000000');
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const usage = z.object({
  measured_input_tokens: count, measured_output_tokens: count, measured_attempts: count,
  held_input_tokens: count.nullable(), held_output_tokens: count, held_attempts: count,
  output_limit: count.nullable(), total_limit: count.nullable(),
  remaining_output_tokens: count.nullable(), remaining_total_tokens: count.nullable(),
}).strict().superRefine((v, ctx) => {
  const remaining = (limit: number | null, spent: bigint) => limit === null ? null : Number(BigInt(limit) > spent ? BigInt(limit) - spent : BigInt(0));
  const output = BigInt(v.measured_output_tokens) + BigInt(v.held_output_tokens);
  if (v.remaining_output_tokens !== remaining(v.output_limit, output) ||
      (v.total_limit !== null && v.held_input_tokens === null) ||
      v.remaining_total_tokens !== remaining(v.total_limit, output + BigInt(v.measured_input_tokens) + BigInt(v.held_input_tokens ?? 0)))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Inconsistent task allowance.' });
});
const response = z.object({ schema: z.literal('hypermesh.conductor.task-usage.v1'), outcome: z.literal('available'), usage }).strict();
export type TaskUsage = z.infer<typeof usage>;
export function parseTaskUsage(value: unknown) { return response.parse(value); }
