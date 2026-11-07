import {afterEach,expect,it} from "vitest";
import {clearCertificationIntents,loadCertificationIntents,saveCertificationIntents,certificationScope,certificationAccount} from "./certification-intents";
afterEach(clearCertificationIntents);
const id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
it("retains unresolved identities and successful continuation through renewal remounts",()=>{
 const scope=certificationScope("network-a","operator-a");
 saveCertificationIntents(scope,{attempts:{"host:model":id},continuation:{host:"Lab host",run:id}});
 expect(loadCertificationIntents(scope)).toEqual({attempts:{"host:model":id},continuation:{host:"Lab host",run:id}});
 expect(sessionStorage.getItem("spanopticon.operator.certification-intents")).not.toContain("accessToken");
});
it.each([["network-b","operator-a"],["network-a","operator-b"]])("clears old ownership when scope changes to %s/%s",(tenant,account)=>{
 const old=certificationScope("network-a","operator-a");saveCertificationIntents(old,{attempts:{"host:model":id},continuation:{host:"Lab host",run:id}});
 expect(loadCertificationIntents(certificationScope(tenant,account)).continuation).toBeNull();
 expect(loadCertificationIntents(old).attempts).toEqual({});
});
it("does not clear scoped work during transient loading without an identity",()=>{
 const scope=certificationScope("network-a","operator-a");saveCertificationIntents(scope,{attempts:{"host:model":id},continuation:null});
 loadCertificationIntents(null);expect(loadCertificationIntents(scope).attempts).toEqual({"host:model":id});
});
it("rejects malformed continuation commands in tab storage",()=>{
 sessionStorage.setItem("spanopticon.operator.certification-intents",JSON.stringify({scope:"scope",value:{attempts:{},continuation:{host:"Lab",run:"not-a-uuid; command"}}}));
 expect(loadCertificationIntents("scope").continuation).toBeNull();
});

it("preserves a stable subject for older native sessions without storing their tokens",()=>{
 const token="h."+btoa(JSON.stringify({sub:"native-account",exp:123}))+".s";
 const account=certificationAccount({accessToken:token});expect(account).toBe("native-account");
 saveCertificationIntents(certificationScope("network-a",account),{attempts:{"host:model":id},continuation:null});
 expect(sessionStorage.getItem("spanopticon.operator.certification-intents")).not.toContain(token);
 expect(certificationAccount({accessToken:"opaque"})).toBeNull();
});
