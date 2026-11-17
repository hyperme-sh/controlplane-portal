import { z } from "zod";
import { parseRecipeValidation } from "./conductor-validation";
const base = { schema: z.literal("hypermesh.conductor.recipe-draft.v1") };
const results = z.discriminatedUnion("outcome", [
 z.object({ ...base, outcome: z.literal("loaded"), revision: z.string().uuid().nullable(), recipe: z.string().max(65536).nullable() }).strict(),
 z.object({ ...base, outcome: z.literal("saved"), revision: z.string().uuid(), recipe: z.null() }).strict(),
 z.object({ ...base, outcome: z.literal("conflict"), revision: z.null(), recipe: z.null() }).strict(),
 z.object({ ...base, outcome: z.literal("rejected"), revision: z.null(), recipe: z.null(), field: z.string() }).strict(),
]);
export type DraftResult = z.infer<typeof results>;
export function parseDraftResult(text: string): DraftResult {
 if (text.length > 524288) throw Error("Invalid draft response.");
 const result = results.parse(JSON.parse(text));
 if (result.outcome === "loaded" && ((result.recipe === null) !== (result.revision === null) || result.recipe !== null && new TextEncoder().encode(result.recipe).length > 65536)) throw Error("Invalid draft response.");
 if (result.outcome === "rejected") parseRecipeValidation(JSON.stringify({schema:"hypermesh.conductor.recipe-validation.v1",valid:false,field:result.field}));
 return result;
}
export type DraftAction = {action:"read"} | {action:"save"; expected_revision:string|null;recipe:string};
