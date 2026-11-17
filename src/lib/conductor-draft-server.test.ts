import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {conductorDraft} from "./conductor-draft-server";
const scope={tenant_id:"00000000-0000-4000-8000-000000000001",organization_id:"00000000-0000-4000-8000-000000000002"};
const session={accountSubject:"actor",accessToken:"oidc"};
const secret="dedicated-draft-credential-000000001",revision="00000000-0000-4000-8000-000000000003";
const binding={...scope,subject:"actor",endpoint:"https://conductor.test",token_env:"PORTAL_CONDUCTOR_DRAFT_TOKEN_TEST"};
const loaded={schema:"hypermesh.conductor.recipe-draft.v1",outcome:"loaded",revision:null,recipe:null};
const save={...scope,action:"save",expected_revision:null,recipe:'{"schema":"hypermesh.conductor.recipe.v1"}'};
function request(body:unknown={...scope,action:"read"},headers={}){return new Request("https://portal.test/api/conductor/draft",{method:"POST",headers:{Origin:"https://portal.test","Content-Type":"application/json",Authorization:"Bearer tenant-session",...headers},body:JSON.stringify(body)});}
function fetcher(result:unknown=loaded,authority:Record<string,unknown>={}){return vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
 if(String(url).includes('/authority/'))return Response.json({...JSON.parse(String(init?.body)),subject:"actor",observed_at:new Date().toISOString(),...authority});
 if(result instanceof Error)throw result;
 return result instanceof Response?result:Response.json(result);
});}
beforeEach(()=>{vi.stubEnv("AUTH_URL","https://portal.test");vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL","https://user.test");vi.stubEnv("PORTAL_CONDUCTOR_DRAFT_ENABLED","true");vi.stubEnv("PORTAL_CONDUCTOR_DRAFT_BINDINGS",JSON.stringify([binding]));vi.stubEnv(binding.token_env,secret);});
afterEach(()=>vi.unstubAllEnvs());
it('defaults off and does not derive write access from read/reload grants',async()=>{
 const call=fetcher();vi.stubEnv("PORTAL_CONDUCTOR_DRAFT_ENABLED","");expect((await conductorDraft(request(),session,call)).status).toBe(503);expect(call).not.toHaveBeenCalled();
});
it.each([null,{}, {...session,authError:"expired"}])('requires session %j',async s=>{const call=fetcher();expect((await conductorDraft(request(),s,call)).status).toBe(401);expect(call).not.toHaveBeenCalled();});
it.each([{subject:"other"},{tenant_id:scope.organization_id},{organization_id:scope.tenant_id},{observed_at:"2000-01-01T00:00:00Z"},{request_id:"wrong"}])('rejects authority mismatch %j',async authority=>{const call=fetcher(loaded,authority);expect((await conductorDraft(request(save),session,call)).status).toBe(403);expect(call).toHaveBeenCalledTimes(1);});
it.each([[],[binding,binding],[{...binding,subject:"other"}],[{...binding,token_env:"PORTAL_CONDUCTOR_RELOAD_TOKEN_TEST"}]].map(bindings=>[bindings]))('requires dedicated assignment %j',async bindings=>{vi.stubEnv("PORTAL_CONDUCTOR_DRAFT_BINDINGS",JSON.stringify(bindings));const call=fetcher();expect((await conductorDraft(request(),session,call)).status).toBeGreaterThanOrEqual(400);expect(call).not.toHaveBeenCalled();});
it.each([{...save,subject:"injected"},{...save,expected_revision:undefined},{...save,endpoint:"https://attacker.test"},{...scope,action:"read",recipe:"private"}])('rejects uncontrolled input %j',async body=>{const call=fetcher();expect((await conductorDraft(request(body),session,call)).status).toBe(400);expect(call).not.toHaveBeenCalled();});
it('checks authority then forwards only the bound scope, subject and dedicated credential',async()=>{
 const call=fetcher({...loaded,outcome:"saved",revision});const response=await conductorDraft(request(save),session,call);expect(response.status).toBe(200);
 expect(call).toHaveBeenCalledTimes(2);expect(JSON.parse(String(call.mock.calls[0][1]?.body))).not.toHaveProperty('recipe');
 const [url,init]=call.mock.calls[1];expect(String(url)).toBe('https://conductor.test/v1/recipes/draft');expect(init?.redirect).toBe('error');
 expect(init?.headers).toMatchObject({'X-Conductor-Recipe-Token':secret});expect(init?.headers).not.toHaveProperty('Authorization');expect(JSON.parse(String(init?.body))).toEqual({...save,subject:"actor"});expect(response.headers.get('cache-control')).toBe('private, no-store');
});
it.each([409,422])('preserves fixed conflict/rejection %s',async status=>{const result=status===409?{...loaded,outcome:"conflict"}:{...loaded,outcome:"rejected",field:"cheap-model"};const call=fetcher(Response.json(result,{status}));const response=await conductorDraft(request(save),session,call);expect(response.status).toBe(status);expect(await response.json()).toEqual(result);});
it('marks failed submissions unknown without exposing upstream text or retrying',async()=>{const call=fetcher(Error('private credential'));const response=await conductorDraft(request(save),session,call);expect(response.status).toBe(503);expect(await response.json()).toMatchObject({outcome:'unknown'});expect(call).toHaveBeenCalledTimes(2);});
it('refuses secret echoes and malformed success',async()=>{for(const value of [{...loaded,revision,recipe:secret},{...loaded,outcome:'saved',revision:null}]){const response=await conductorDraft(request(save),session,fetcher(value));expect(response.status).toBe(503);expect(await response.text()).not.toContain(secret);}});
