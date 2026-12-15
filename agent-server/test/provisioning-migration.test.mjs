import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {planProvisioning,provisioningDigest} from '../scripts/migration/provisioning.mjs';

function fixture(){
 const time='2026-12-15T00:00:00.000Z',workspaces=[randomUUID(),randomUUID()];
 const source={schema:'jadera-provisioning-export/1',rows:{
  app_instance:workspaces.map((workspace_id,i)=>({id:randomUUID(),workspace_id,tenant_id:null,product_code:'legacy-original',status:i?'deprovisioned':'provisioned',env:'prod',provisioned_at:time,created_at:time,updated_at:time})),
  provision_seq:workspaces.map((workspace_id,i)=>({id:randomUUID(),workspace_id,product_code:'legacy-original',last_seq:String(i+1),updated_at:time})),
  webhook_delivery:[{id:randomUUID(),delivery_id:'original-event',type:'tenant.deprovisioned',occurred_at:time,result:'processed',created_at:time}],
 }};
 return {source,mapping:{productId:randomUUID(),sourceProductCode:'legacy-original',targetProductCode:'jadera',authorityHash:'a'.repeat(64),workspaces:workspaces.map(workspaceId=>({workspaceId,tenantId:null}))}};
}

test('C3 migration preserves explicitly mapped null rollups, revoked lifecycle and original source bytes',()=>{
 const {source,mapping}=fixture(),before=JSON.stringify(source),plan=planProvisioning(source,mapping);
 assert.equal(plan.sourceHash,provisioningDigest(source));assert.equal(plan.automaticDispatch,false);
 for(const table of Object.keys(source.rows)){
  const expected=source.rows[table].map(r=>({...r,...(table==='webhook_delivery'?{}:{product_code:'jadera'})}));
  assert.deepEqual(plan.target[table].map(r=>Object.fromEntries(Object.keys(r).sort().map(k=>[k,r[k]]))).sort((a,b)=>a.id.localeCompare(b.id)),expected.map(r=>Object.fromEntries(Object.keys(r).sort().map(k=>[k,r[k]]))).sort((a,b)=>a.id.localeCompare(b.id)));
 }
 assert.equal(JSON.stringify(source),before);
 assert.equal(plan.target.app_instance.find(r=>r.status==='deprovisioned').tenant_id,null);
 assert.deepEqual(planProvisioning(source,mapping),plan);
});

test('C3 nullable rollups still require exact explicit source references for every workspace',()=>{
 const {source,mapping}=fixture();
 for(const tenantId of [undefined,'',false,0,'invalid',{}]){
  const changed=structuredClone(mapping);changed.workspaces[0].tenantId=tenantId;
  assert.throws(()=>planProvisioning(source,changed),{code:'PROVISIONING_MAPPING_INVALID'});
 }
 for(const changed of [
  {...mapping,workspaces:mapping.workspaces.slice(1)},
  {...mapping,workspaces:[{...mapping.workspaces[0],tenantId:randomUUID()},mapping.workspaces[1]]},
 ])assert.throws(()=>planProvisioning(source,changed),{code:'PROVISIONING_SCOPE_MISMATCH'});
 const known=structuredClone(source);known.rows.app_instance[0].tenant_id=randomUUID();
 assert.throws(()=>planProvisioning(known,mapping),{code:'PROVISIONING_SCOPE_MISMATCH'});
 const exact=structuredClone(mapping);exact.workspaces[0].tenantId=known.rows.app_instance[0].tenant_id;
 assert.doesNotThrow(()=>planProvisioning(known,exact));
});
