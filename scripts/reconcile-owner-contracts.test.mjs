import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicContract } from './reconcile-owner-contracts.mjs';

function fixture() {
  return { configured_sources: ['user','payment'], public_routes: [{prefix:'/api/v1/users',service_id:'user'}, {prefix:'/api/v1/payments',service_id:'payment'}],
    spec: { openapi:'3.1.0', 'x-controlplane-edge-meta':{sources:['controlplane-edge','user','payment']}, paths:{
      '/_upstream/user/api/v1/users':{get:{operationId:'list',responses:{200:{content:{'application/json':{schema:{$ref:'#/components/schemas/user__Page'}}}}},security:[{Bearer:[]}]}},
      '/_upstream/user/internal/authority':{get:{responses:{200:{description:'private'}}}},
      '/_upstream/user/api/v1/users-export':{get:{responses:{200:{description:'boundary'}}}},
      '/_upstream/payment/api/v1/users':{get:{responses:{200:{description:'wrong owner'}}}},
    },components:{schemas:{user__Page:{type:'object',properties:{next:{$ref:'#/components/schemas/user__Page'}}},private__Secret:{type:'string'}},securitySchemes:{Bearer:{type:'http',scheme:'bearer'}}}} };
}
test('public projection preserves recursive models and security but excludes internal, boundary and wrong-owner paths',()=>{
  const result=publicContract(fixture());
  assert.deepEqual(Object.keys(result.paths),['/api/v1/users']);
  assert.deepEqual(Object.keys(result.components.schemas),['user__Page']);
  assert.equal(result.components.securitySchemes.Bearer.scheme,'bearer');
  assert.equal(result.paths['/api/v1/users'].get.operationId,'user__list');
});
test('missing owners, fetch errors, dangling references and external references refuse rather than qualify partial schemas',()=>{
  const mutations=[v=>v.spec['x-controlplane-edge-meta'].sources.pop(),v=>v.spec['x-controlplane-edge-meta'].fetch_errors=[{service:'payment'}],v=>delete v.spec.components.schemas.user__Page,v=>v.spec.components.schemas.user__Page.properties.next.$ref='https://external.invalid/schema'];
  for(const mutate of mutations){const value=fixture();mutate(value);assert.throws(()=>publicContract(value));}
});
