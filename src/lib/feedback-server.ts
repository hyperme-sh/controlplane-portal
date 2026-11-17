import { createHash } from "node:crypto";
import { feedbackInput, consentResult, minimizeFeedback, NOTICE, PURPOSE } from "./feedback-contract";

type Session = {accountSubject?:string; accessToken?:string; authError?:string}|null;
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const refuse=(status=503)=>reply({error:"Feedback is unavailable. No successful send is confirmed."},status);
async function boundedJson(body:ReadableStream<Uint8Array>|null, limit:number, timeout=3000):Promise<unknown> {
  if(!body)throw Error();
  const reader=body.getReader(); let expired=false;
  const timer=setTimeout(()=>{expired=true;void reader.cancel().catch(()=>{});},timeout);
  const parts:Uint8Array[]=[];let size=0;
  try {
    for(;;){const {done,value}=await reader.read();if(expired)throw Error();if(done)break;size+=value.length;if(size>limit)throw Error();parts.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  } finally {clearTimeout(timer);void reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function feedbackRequest(request:Request, session:Session, fetcher:typeof fetch=fetch):Promise<Response> {
  if(!session?.accountSubject || !session.accessToken || session.authError)return refuse(401);
  if(process.env.PORTAL_FEEDBACK_ENABLED!=="true")return refuse();
  try {
    const site=new URL(process.env.AUTH_URL??"");
    const endpoint=new URL(process.env.PORTAL_FEEDBACK_INTAKE_URL??"");
    if(site.protocol!=="https:" || request.headers.get("origin")!==site.origin)return refuse(403);
    if(endpoint.protocol!=="https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname!=="/")return refuse();
    if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return refuse(415);
    const parsed=feedbackInput.safeParse(await boundedJson(request.body,24576));
    if(!parsed.success)return refuse(400);
    const input=parsed.data;
    // The server-owned session is already bound by Auth.js. Intake still verifies
    // signature, issuer, audience and membership; decoding here grants no authority.
    const token=session.accessToken;
    if(token.length>16384 || !/^[A-Za-z0-9_.-]+$/.test(token))return refuse(401);
    const claims=JSON.parse(Buffer.from(token.split(".")[1]??"","base64url").toString("utf8"));
    if(typeof claims.iss!=="string" || !claims.iss || claims.sub!==session.accountSubject || claims.tenant_id!==input.tenant_id || typeof claims.device_id!=="string" || !claims.device_id ||
       typeof claims.exp!=="number" || claims.exp*1000<=Date.now())return refuse(403);
    const scope=createHash("sha256").update(JSON.stringify([claims.iss,claims.sub,claims.tenant_id,claims.device_id])).digest("hex");
    if(input.action!=="read" && input.scope!==scope)return refuse(409);
    let path="/v1/consent", method="GET", body:unknown;
    const headers:Record<string,string>={Authorization:`Bearer ${token}`,"Content-Type":"application/json"};
    if(input.action==="consent"){
      method="PUT";body={enabled:input.enabled,expected_revision:input.expected_revision,notice:NOTICE,purpose:PURPOSE};
    } else if(input.action==="submit") {
      if(minimizeFeedback(input.title)!==input.title || minimizeFeedback(input.body)!==input.body)return refuse(422);
      path="/v1/reports";method="POST";headers["Idempotency-Key"]=input.request_id;
      body={consent_revision:input.consent_revision,category:input.category,component:"portal",title:input.title,body:input.body,preview_confirmed:true};
    }
    const result=await fetcher(new URL(path,endpoint),{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
    if(!result.ok){void result.body?.cancel().catch(()=>{});return refuse([401,403,409,429].includes(result.status)?result.status:503);}
    const data=await boundedJson(result.body,24576);
    if(input.action!=="submit")return reply(consentResult.parse({...data as object,scope}));
    const state=(data as {state?:unknown})?.state;
    if(typeof state!=="string" || !["pending","duplicate","spam","accepted","rejected","publishing","published","unknown"].includes(state))return refuse();
    return reply({state}); // Never return upstream text, identity or provider errors.
  } catch {return refuse();}
}
