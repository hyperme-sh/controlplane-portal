import { z } from "zod";
export const modelFeatures = ['chat', 'streaming', 'tools', 'structured_output', 'image', 'embeddings', 'ocr'] as const;
const label = z.string().min(1).max(1024).refine(value => Boolean(value.trim()) && !/[\p{Cc}\p{Cf}]/u.test(value));
const state = z.enum(['verified', 'unknown', 'unsupported']);
const model = z.object({ model: label, runtime_revision: label, protocol: label, local: z.boolean(),
  configured_context_window_tokens: z.number().int().min(0).max(2147483647),
  features: z.object({ chat: state, streaming: state, tools: state, structured_output: state, image: state, embeddings: state, ocr: state }).strict(),
}).strict();
const catalog = z.object({ schema: z.literal('hypermesh.conductor.models.v1'), tiers: z.object({ cheap: model.optional(), frontier: model.optional() }).strict() }).strict();
export type ConductorModels = z.infer<typeof catalog>;
export function parseConductorModels(text: string): ConductorModels {
  if (text.length > 65536 || new TextEncoder().encode(text).length > 65536) throw Error('Invalid Conductor model response.');
  return catalog.parse(JSON.parse(text));
}
