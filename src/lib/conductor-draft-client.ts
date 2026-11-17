import { getEdgeAuthSnapshot } from "./edge-openapi";
import { readBoundedIdentityJson } from "./device-transfer/bounded-json";
import { parseDraftResult, type DraftAction, type DraftResult } from "./conductor-drafts";
export async function storedConductorDraft(signal:AbortSignal, action:DraftAction):Promise<DraftResult> {
 const auth=getEdgeAuthSnapshot();
 if(auth.tokenKind!=="tenant_session"||!auth.accessToken||!auth.tenantId||!auth.organizationId) throw Error("Select an authorized organization.");
 if(action.action==="save"&&new TextEncoder().encode(action.recipe).length>65536) throw Error("Recipe must be 64 KiB or smaller.");
 const response=await fetch("/api/conductor/draft",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+auth.accessToken},body:JSON.stringify({...action,tenant_id:auth.tenantId,organization_id:auth.organizationId}),credentials:"same-origin",cache:"no-store",redirect:"error",signal});
 if(![200,409,422].includes(response.status)){void response.body?.cancel().catch(()=>{});throw Error("Draft outcome unavailable.");}
 const result=parseDraftResult(JSON.stringify(await readBoundedIdentityJson(response,524288,signal)));
 if((response.status===409&&result.outcome!=="conflict")||(response.status===422&&result.outcome!=="rejected")||(response.status===200&&result.outcome!==(action.action==="save"?"saved":"loaded"))) throw Error("Invalid draft response.");
 const current=getEdgeAuthSnapshot();
 if(signal.aborted||current.accessToken!==auth.accessToken||current.tenantId!==auth.tenantId||current.organizationId!==auth.organizationId||current.tokenKind!=="tenant_session") throw Error("Organization authority changed.");
 return result;
}
