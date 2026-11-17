import { z } from "zod";
export const CRASH_NOTICE = "portal-crashes-v1";
export const CRASH_PURPOSE = "product-reliability";
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const scope = z.string().regex(/^[a-f0-9]{64}$/);
export const browserCrashInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }).strict(),
  z.object({ action: z.literal("consent"), scope, enabled: z.boolean(), expected_revision: revision }).strict(),
  z.object({ action: z.literal("report"), scope, consent_revision: revision.min(1),
    kind: z.enum(["unhandled-error", "unhandled-rejection", "render-error"]) }).strict(),
]);
export const browserCrashConsent = z.object({ scope, enabled: z.boolean(), revision,
  notice: z.literal(CRASH_NOTICE), purpose: z.literal(CRASH_PURPOSE) }).strict();
export type BrowserCrashConsent = z.infer<typeof browserCrashConsent>;
export type BrowserCrashInput = z.infer<typeof browserCrashInput>;
export type BrowserCrashKind = "unhandled-error" | "unhandled-rejection" | "render-error";
