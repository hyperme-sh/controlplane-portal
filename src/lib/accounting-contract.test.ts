import { describe, expect, it } from "vitest";
import { accountingRequestSchema, decodeAccounting } from "./accounting-contract";
const scope = { tenant_id: "tenant", subject_id: "subject" };
describe("accounting wire contract", () => {
  it("accepts additive peer fields but rejects wrong scope and unsafe numbers", () => {
    const caps = {scope, units:["tokens"],operations:["balance"],checkout:false, future_field:true};
    expect(decodeAccounting("capabilities",caps,scope)).toMatchObject({checkout:false});
    expect(() => decodeAccounting("capabilities",caps,{...scope,subject_id:"other"})).toThrow();
    const q = {amount:1,unit:"tokens"};
    const balance = {scope,available:q,reserved:q,consumed:q};
    expect(() => decodeAccounting("balance",balance,scope,{unit:"hours"})).toThrow();
    expect(() => decodeAccounting("balance",{...balance,available:{...q,amount:2**53}},scope,{unit:"tokens"})).toThrow();
  });
  it("does not admit mutations or caller-selected subjects", () => {
    const body = {tenant_id:"00000000-0000-4000-8000-000000000001", organization_id:"00000000-0000-4000-8000-000000000002",operation:"capabilities"};
    expect(accountingRequestSchema.safeParse(body).success).toBe(true);
    expect(accountingRequestSchema.safeParse({...body,subject_id:"other"}).success).toBe(false);
    expect(accountingRequestSchema.safeParse({...body,operation:"settle"}).success).toBe(false);
    expect(accountingRequestSchema.safeParse({...body,operation:"balance"}).success).toBe(false);
  });
});
