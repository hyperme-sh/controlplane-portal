import { z } from "zod";

export const NOTICE = "human-reports-v1";
export const PURPOSE = "product-feedback";
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const tenant = z.uuid();
const scope = z.string().regex(/^[0-9a-f]{64}$/);
export const feedbackInput = z.discriminatedUnion("action", [
  z.object({action:z.literal("read"), tenant_id:tenant}).strict(),
  z.object({action:z.literal("consent"), tenant_id:tenant, enabled:z.boolean(), expected_revision:revision, scope}).strict(),
  z.object({action:z.literal("submit"), tenant_id:tenant, request_id:z.uuid(), consent_revision:revision.min(1), scope,
    category:z.enum(["bug","feature"]), title:z.string().min(4).max(160), body:z.string().min(10).max(4000), preview_confirmed:z.literal(true)}).strict(),
]);
export const consentResult = z.object({scope, enabled:z.boolean(), revision, notice:z.literal(NOTICE), purpose:z.literal(PURPOSE)});
export type Consent = z.infer<typeof consentResult>;
export type Draft = {category:"bug"|"feature"; title:string; body:string};

/** Conservative local minimization, not a guarantee that free text is anonymous. */
export function minimizeFeedback(text:string):string {
  return text.normalize("NFKC")
    .replace(/```[\s\S]*?(?:```|$)/g,"[removed code]")
    .replace(/\b(?:prompt(?: body)?|file contents?|clipboard|conversation|source code)\s*:[\s\S]*$/gi,"[removed excerpt]")
    .replace(/-----BEGIN [\s\S]*$/g,"[removed key]")
    .replace(/^.*(?:password|passphrase|passwd|api.?key|access.?key|token|secret|authorization|connection.?string|serial|dsn)\s*[=:].*$/gim,"[removed private value]")
    .replace(/\bBearer\s+\S+/gi,"[removed credential]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,"[removed credential]")
    .replace(/https?:\/\/[^\s<>]+/gi,"[removed link]")
    .replace(/(?<![\w.+-])[\w.+-]+@(?:[\w-]*\.)+[a-z]{2,}/gi,"[removed email]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,"[removed address]")
    .replace(/\b[\da-f]*:[\da-f:]+\b/gi,"[removed address]")
    .replace(/(?:[a-z]:\\|\/(?:home|Users|var|tmp|etc|mnt)\/|~\/)[^\s]+/gi,"[removed path]")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,"").trim();
}
export function previewFeedback(draft:Draft):Draft {
  return {...draft,title:minimizeFeedback(draft.title).slice(0,160),body:minimizeFeedback(draft.body).slice(0,4000)};
}
