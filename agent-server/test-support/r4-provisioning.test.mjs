import test from 'node:test';import assert from 'node:assert/strict';import {createHmac,randomUUID} from 'node:crypto';
import {environment} from './r21-fixtures.mjs';import {receiveProvisioning,verifyProvisionSignature} from '../dist/persistence/provisioning.js';
test('C42 C3 raw authentication, atomic ordered lifecycle, rollback and independent workspace isolation',{timeout:90000},async t=>{
 const env=await environment();t.after(()=>env.close());const secret='synthetic-c3-contract-test',now=Math.floor(Date.now()/1000),binding={tenant_id:randomUUID(),workspace_id:randomUUID()},base={...binding,application:'bidproposal',type:'tenant.provisioned',occurred_at:now};
 await env.fixture({binding:{tenantId:binding.tenant_id,workspaceId:binding.workspace_id,productId:randomUUID()}});
 const sign=(bytes,time=now,key=secret)=>'t='+time+',v1='+createHmac('sha256',key).update(time+'.').update(bytes).digest('hex');
 const failures=[],options={connectionString:env.serviceUrl,secrets:[secret],nowSeconds:now,observeFailure:code=>failures.push(code)},send=async(e,extra={},headers={id:null,type:null})=>{const raw=Buffer.from(JSON.stringify(e));return receiveProvisioning({...options,...extra},raw,sign(raw),headers);};
 const first={...base,id:'first-'+randomUUID(),seq:0},raw=Buffer.from(JSON.stringify(first));
 assert.equal(verifyProvisionSignature(raw,sign(raw,now-301),[secret],now),false);assert.equal(verifyProvisionSignature(raw,sign(raw),['wrong',secret],now),true);assert.equal(verifyProvisionSignature(Buffer.concat([raw,Buffer.from(' ')]),sign(raw),[secret],now),false);
 assert.equal((await receiveProvisioning(options,raw,'t='+now+',v1='+'0'.repeat(64),{id:null,type:null})).status,401);
 assert.equal((await send({...first,application:'other'})).status,400);assert.equal((await send(first,{}, {id:'wrong',type:null})).status,400);
 assert.equal((await env.admin.query('SELECT count(*)::int n FROM vx_provision.webhook_delivery')).rows[0].n,0);
 const concurrent=await Promise.all(Array.from({length:4},()=>send(first)));assert.equal(concurrent.filter(r=>r.body.reason==='processed').length,1,JSON.stringify(failures));assert.equal(concurrent.filter(r=>r.body.reason==='duplicate').length,3);
 const failed={...base,id:'rollback-'+randomUUID(),seq:1,type:'tenant.deprovisioned'};assert.equal((await send(failed,{beforeCommit:async()=>{throw new Error('synthetic rollback');}})).status,503);assert.equal((await env.admin.query('SELECT count(*)::int n FROM vx_provision.webhook_delivery WHERE delivery_id=$1',[failed.id])).rows[0].n,0);assert.equal((await send(failed)).body.reason,'processed');
 assert.equal((await send({...base,id:'old-'+randomUUID(),seq:0})).body.reason,'stale');assert.equal((await send({...base,id:'unknown-'+randomUUID(),type:'future.event'})).body.reason,'ignored');
 assert.equal((await send({...base,tenant_id:randomUUID(),id:'wrong-tenant-'+randomUUID(),seq:2})).status,503);
 const other={...base,workspace_id:randomUUID(),tenant_id:randomUUID(),id:'second-'+randomUUID(),seq:0};assert.equal((await send(other)).status,200);
 const rows=(await env.admin.query('SELECT workspace_id,tenant_id,status FROM vx_provision.app_instance ORDER BY workspace_id')).rows;assert.equal(rows.length,2);assert.equal(rows.find(r=>r.workspace_id===binding.workspace_id).status,'deprovisioned');assert.equal(rows.find(r=>r.workspace_id===other.workspace_id).status,'provisioned');assert.equal((await env.admin.query('SELECT count(*)::int n FROM proposal.projects')).rows[0].n,1);
});
