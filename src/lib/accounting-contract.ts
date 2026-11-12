import { z } from "zod";

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/);
export const scopeSchema = z.object({ tenant_id: id, subject_id: id });
const amountSchema = z.union([
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).transform(String),
  z.string().regex(/^(0|[1-9][0-9]{0,18})$/),
]).refine(value => /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= BigInt("9223372036854775807"));
export const quantitySchema = z.object({ amount: amountSchema, unit: id });
export const capabilitiesSchema = z.object({ scope: scopeSchema, units: z.array(id).min(1), operations: z.array(id), checkout: z.boolean().default(false), reference_entitlements: z.boolean().default(false), hosted_module: z.string().url().optional() });
export const balanceSchema = z.object({ scope: scopeSchema, available: quantitySchema, reserved: quantitySchema, consumed: quantitySchema });
export const entitlementSchema = z.object({ scope: scopeSchema, entitlement_id: id, resource: id, allowed: z.boolean(), expires_at: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), quantity: quantitySchema.nullish() });
export type AccountingScope = z.infer<typeof scopeSchema>;
export type AccountingCapabilities = z.infer<typeof capabilitiesSchema>;
export type AccountingBalance = z.infer<typeof balanceSchema>;
export type AccountingEntitlement = z.infer<typeof entitlementSchema>;
export type AccountingOperation = "capabilities" | "balance" | "entitlement";
export const accountingRequestSchema = z.object({
  tenant_id: z.string().uuid(), organization_id: z.string().uuid(),
  operation: z.enum(["capabilities", "balance"]),
  unit: id.optional(),
}).strict().superRefine((value, ctx) => {
  if ((value.operation === "balance") !== (value.unit !== undefined))
    ctx.addIssue({ code: "custom", message: "Invalid operation payload" });
});
export type AccountingRequest = z.infer<typeof accountingRequestSchema>;

export function decodeAccounting(operation: AccountingOperation, raw: unknown, scope: AccountingScope, input: {unit?: string; resource?: string} = {}) {
  const result = operation === "capabilities" ? capabilitiesSchema.parse(raw) :
    operation === "balance" ? balanceSchema.parse(raw) : entitlementSchema.parse(raw);
  if (result.scope.tenant_id !== scope.tenant_id || result.scope.subject_id !== scope.subject_id)
    throw new Error("Accounting scope mismatch");
  if ("available" in result && [result.available, result.reserved, result.consumed].some(q => q.unit !== input.unit))
    throw new Error("Accounting unit mismatch");
  if ("resource" in result && result.resource !== input.resource) throw new Error("Accounting resource mismatch");
  return result;
}
