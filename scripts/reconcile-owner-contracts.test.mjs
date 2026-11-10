import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicContract } from './reconcile-owner-contracts.mjs';

function fixture() {
  return { configured_sources: ['user','payment'], public_routes: [{prefix:'/api/v1/users',service_id:'user'}, {prefix:'/api/v1/payments',service_id:'payment'}],
    spec: { openapi:'3.1.0', 'x-controlplane-edge-meta':{sources:['controlplane-edge','user','payment']}, paths:{
      '/_upstream/user/api/v1/users':{get:{operationId:'list',responses:{200:{content:{'application/json':{schema:{$ref:'#/components/schemas/user__Page'}}}}},security:[{Bearer:[]}]}},
      '/_upstream/user/api/v1/users/internal/authority':{get:{responses:{200:{description:'nested private'}}}},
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
  const mutations=[v=>v.spec['x-controlplane-edge-meta'].sources.pop(),v=>v.spec['x-controlplane-edge-meta'].fetch_errors=[{service:'payment'}],v=>delete v.spec.components.schemas.user__Page,v=>v.spec.components.schemas.user__Page.properties.next.$ref='https://external.invalid/schema',v=>v.spec.components.schemas.user__Page.$dynamicRef='https://external.invalid/dynamic'];
  for(const mutate of mutations){const value=fixture();mutate(value);assert.throws(()=>publicContract(value));}
});
test('document security is retained and explicit anonymous operation overrides remain anonymous',()=>{
  const value=fixture();value.spec.security=[{Bearer:[]}];delete value.spec.paths['/_upstream/user/api/v1/users'].get.security;
  value.spec.paths['/_upstream/user/api/v1/users'].post={security:[],responses:{200:{description:'public'}}};
  const result=publicContract(value);
  assert.deepEqual(result.security,[{Bearer:[]}]);assert.equal(result.components.securitySchemes.Bearer.scheme,'bearer');
  assert.deepEqual(result.paths['/api/v1/users'].post.security,[]);
});
test('literal example, default and enum payload refs do not import private models or cause dangling-ref failures',()=>{
  const value=fixture(),schema=value.spec.components.schemas.user__Page;
  schema.example={$ref:'opaque-user-data'};schema.default={$ref:'#/components/schemas/private__Secret'};schema.enum=[{$ref:'literal'}];
  value.spec.paths['/_upstream/user/api/v1/users'].get.responses[200].content['application/json'].examples={sample:{value:{$ref:'#/components/schemas/private__Secret'}}};
  const result=publicContract(value);
  assert.deepEqual(Object.keys(result.components.schemas),['user__Page']);
  assert.deepEqual(result.components.schemas.user__Page.example,{$ref:'opaque-user-data'});
});
test('inline and component links resolve namespaced operation IDs and projected operation refs',()=>{
  const value=fixture(),response=value.spec.paths['/_upstream/user/api/v1/users'].get.responses[200];
  value.spec.components.links={Self:{operationId:'list'}};
  response.links={inline:{operationId:'list'},component:{$ref:'#/components/links/Self'},pointer:{operationRef:'#/paths/~1_upstream~1user~1api~1v1~1users/get'}};
  const result=publicContract(value),links=result.paths['/api/v1/users'].get.responses[200].links;
  assert.equal(links.inline.operationId,'user__list');assert.equal(result.components.links.Self.operationId,'user__list');
  assert.equal(links.pointer.operationRef,'#/paths/~1api~1v1~1users/get');
});
test('legacy discriminator mappings resolve only to their known owner namespace',()=>{
  const value=fixture();
  value.spec.components.schemas.user__Page.properties.choice={oneOf:[{$ref:'#/components/schemas/user__Choice'}],discriminator:{propertyName:'kind',mapping:{pointer:'#/components/schemas/Choice',bare:'Choice'}}};
  value.spec.components.schemas.user__Choice={type:'object',properties:{kind:{const:'choice'}}};
  value.spec.components.schemas.payment__Choice={type:'string'};
  const result=publicContract(value),mapping=result.components.schemas.user__Page.properties.choice.discriminator.mapping;
  assert.deepEqual(mapping,{pointer:'#/components/schemas/user__Choice',bare:'#/components/schemas/user__Choice'});
  assert.ok(result.components.schemas.user__Choice);assert.equal(result.components.schemas.payment__Choice,undefined);
  delete value.spec.components.schemas.user__Choice;
  assert.throws(()=>publicContract(value),/Missing owner component/);
});
