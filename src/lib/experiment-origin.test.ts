// @vitest-environment node
import { test } from "vitest";
import assert from "node:assert/strict";
import { matchesBrowserOrigin, matchesRequestOrigin } from "./experiment-origin";
test("canonical ingress accepts TLS termination without trusting a forwarded host alone",()=>{
 const site=new URL("https://portal.example.test");const headers={host:site.host,origin:site.origin,"x-forwarded-proto":"https"};
 const request=(overrides:Record<string,string>)=>new Request("http://localhost:3000/api/experiments",{headers:{...headers,...overrides}});
 assert.equal(matchesBrowserOrigin(request({}),site),true);
 assert.equal(matchesRequestOrigin(request({origin:""}),site),true);
 const refusedHeaders:Record<string,string>[]=[{host:"attacker.invalid"},{"x-forwarded-host":"attacker.invalid"},{"x-forwarded-proto":"http"},{"x-forwarded-proto":"https,http"},{origin:"https://attacker.invalid"}];
 for(const override of refusedHeaders) assert.equal(matchesBrowserOrigin(request(override),site),false);
 assert.equal(matchesBrowserOrigin(new Request("http://localhost:3000/api/experiments",{headers:{origin:site.origin,"x-forwarded-host":site.host,"x-forwarded-proto":"https"}}),site),false);
});
