import { z } from "zod";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const tenantId = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  .refine(value => value !== "00000000-0000-0000-0000-000000000000");
const cursor = z.string().regex(/^[\x21-\x7e]{1,512}$/);
const timestamp = z.iso.datetime({ offset: true });
const subject = z.string().trim().min(1).max(160);
const body = z.string().trim().min(1).max(4_000);
// Odoo stores inbound mail and measures its text limits in Unicode code points.
const storedText = (limit: number) => z.string().min(1).max(limit * 2).refine(value =>
  value.length <= limit || Array.from(value).length <= limit);
const storedSubject = storedText(200);
const storedMessage = storedText(10_000);
const scope = { tenant_id: tenantId, view: z.enum(["customer", "operator"]) };
const write = { ...scope, request_id: z.uuid() };

export const supportRequest = z.discriminatedUnion("operation", [
  z.strictObject({ ...scope, operation: z.literal("list"), cursor: cursor.optional() }),
  z.strictObject({ ...scope, operation: z.literal("read"), id, before: id.optional() }),
  z.strictObject({ ...write, operation: z.literal("create"), subject, body, email_updates: z.boolean() }),
  z.strictObject({ ...write, operation: z.literal("reply"), id, body }),
  z.strictObject({ ...write, operation: z.literal("action"), id, action: z.enum(["assign", "resolve", "reopen"]) }),
]);

const summary = z.object({
  id,
  subject: storedSubject,
  status: z.enum(["open", "resolved"]),
  updated_at: timestamp,
  assignee_subject: z.string().max(512).nullable(),
  delivery_status: z.enum(["not_requested", "queued", "sent", "failed", "unknown"]),
  source_reference: z.string().max(512).nullable(),
  version: z.string().max(128).optional(),
});

export const supportList = z.object({
  cases: z.array(summary).max(100),
  next_cursor: cursor.nullable(),
});

export const portalSupportList = supportList.extend({ can_manage: z.boolean() });

export const supportDetail = z.object({
  case: summary.extend({
    older_messages_cursor: id.nullable().optional(),
    messages: z.array(z.object({
      id,
      actor: z.enum(["customer", "operator"]),
      body: storedMessage,
      created_at: timestamp,
    })).max(100),
  }),
});

export type SupportRequest = z.infer<typeof supportRequest>;
export type SupportCaseSummary = z.infer<typeof summary>;
export type SupportCase = z.infer<typeof supportDetail>["case"];
