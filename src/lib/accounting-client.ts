import { z } from "zod";
import { parseAccountingJson } from "./accounting-json";
import { buildEdgeHeaders } from "./edge-headers";
import { getMarketplaceServiceBaseUrl } from "./service-urls";
import { accountingRequestSchema, decodeAccounting, type AccountingRequest, type AccountingBalance, type AccountingCapabilities } from "./accounting-contract";
import { getEdgeAuthSnapshot } from "./edge-openapi";
import { rejectedPresentedCredential } from "./credential-rejection";
import { PortalFetchError } from "./portal-fetch";

export async function accountingRead(input: AccountingRequest, signal?: AbortSignal) {
  const body = accountingRequestSchema.parse(input);
  const auth = getEdgeAuthSnapshot();
  if (auth.tokenKind !== "tenant_session" || !auth.accessToken || auth.tenantId !== body.tenant_id || auth.organizationId !== body.organization_id)
    throw new PortalFetchError("Select an authorized organization", 401);
  const response = await fetch("/api/accounting", { method: "POST", credentials: "same-origin", cache: "no-store", signal,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.accessToken }, body: JSON.stringify(body) });
  recoverCredential(response.status, auth);
  if (!response.ok) throw new PortalFetchError("Accounting could not be loaded", response.status);
  return decodeAccounting(body.operation, await response.json(), {tenant_id: body.tenant_id, subject_id: "org:" + body.organization_id}, body);
}
export const accountingClient = {
  capabilities: (tenant_id: string, organization_id: string, signal?: AbortSignal) => accountingRead({tenant_id,organization_id,operation:"capabilities"},signal) as Promise<AccountingCapabilities>,
  balance: (tenant_id: string, organization_id: string, unit: string, signal?: AbortSignal) => accountingRead({tenant_id,organization_id,operation:"balance",unit},signal) as Promise<AccountingBalance>,
  usage: async (tenant_id: string, organization_id: string, unit: string, signal?: AbortSignal) =>
    (await accountingClient.balance(tenant_id,organization_id,unit,signal)).consumed,
  entitlement: async (scope: OwnerScope, listingId: string, signal?: AbortSignal) => {
    const id = z.string().uuid().parse(listingId);
    return actorEntitlementSchema.parse(await accountingOwnerRequest(scope,getMarketplaceServiceBaseUrl(),
      `/api/v1/marketplace/listings/${id}/access`,"GET",undefined,signal));
  },
};

export type OwnerScope = { tenantId?: string | null; organizationId?: string | null };
const actorEntitlementSchema = z.object({allowed:z.boolean(),purchase_id:z.string().uuid(),
  accounting_ref:z.string(),expires_at:z.number().int().nonnegative().optional()});

/** Private entitlement references come from the serving owner's actor journal. */
export async function accountingOwnerRequest(scope: OwnerScope, base: string, path: string,
    method = "GET", body?: unknown, signal?: AbortSignal) {
  const auth = getEdgeAuthSnapshot();
  if (auth.tokenKind !== "tenant_session" || !auth.accessToken || !scope.tenantId || !scope.organizationId ||
      auth.tenantId !== scope.tenantId || auth.organizationId !== scope.organizationId)
    throw new PortalFetchError("Select an authorized organization",401);
  const headers = new Headers(buildEdgeHeaders(auth)); headers.set("Content-Type","application/json");
  const response = await fetch(base + path,{method,headers,signal,cache:"no-store",redirect:"error",
    body:body === undefined ? undefined : JSON.stringify(body)});
  recoverCredential(response.status, auth);
  if (!response.ok) throw new PortalFetchError("The service refused this action or is unavailable",response.status);
  return parseAccountingJson(await response.text());
}

function recoverCredential(status:number, presented:ReturnType<typeof getEdgeAuthSnapshot>) {
  const current=getEdgeAuthSnapshot();
  if (typeof window !== "undefined" && current.tokenKind === "tenant_session" &&
      current.organizationId === presented.organizationId && rejectedPresentedCredential({status,
        authorization:"Bearer "+presented.accessToken,tenantId:presented.tenantId,
        accessToken:current.accessToken,currentTenantId:current.tenantId})) {
    window.dispatchEvent(new CustomEvent("portal:refresh-tenant",{detail:{accessToken:current.accessToken,tenantId:current.tenantId}}));
  }
}
