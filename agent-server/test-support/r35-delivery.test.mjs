import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {r31Environment,cmd,actions} from './r31-fixtures.mjs';
import {writingFixture} from './r34-fixtures.mjs';
import {createDeliveryWorkflow} from '../dist/delivery/workflow.js';
import {readPackage,readXml} from '../dist/delivery/package.js';
import {scope} from './database-fixtures.mjs';
import {settings} from './r21-fixtures.mjs';
test('R35 isolated PG writing handoff to persistent native DOCX and authorized download',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await writingFixture(env,{flags:{evidence:true}});await f.prepare();await f.finish();const originalCalls=f.services.calls.length;
 const w=createDeliveryWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,worker:settings});
 const preview=await w.service.preview(f.scope,f.projectId,f.versionId);assert(preview.canAssemble);assert.equal((await w.read(f.projectId,f.versionId)).deliveries.length,0);
 const command=cmd({fingerprint:preview.fingerprint,formats:['docx'],mode:'draft'});const run=await w.start(f.projectId,f.versionId,command);for(let i=0;i<6;i++)await w.tick('delivery-test');
 const view=await w.read(f.projectId,f.versionId);assert.equal(view.deliveries.length,1);const d=view.deliveries[0];assert.equal(d.execution.state,'succeeded',JSON.stringify(d.execution));assert.equal(d.status,'draft');assert.equal(d.entries.length,1);assert.equal(f.services.calls.length,originalCalls);
 const download=await w.service.download(f.scope,f.projectId,f.versionId,d.id,'docx');assert(download.headers['content-disposition'].includes('%E8%8D%89%E7%A8%BF'));const xml=readXml(readPackage(download.bytes),'word/document.xml');assert(xml.includes('实施单元'));assert(xml.includes('先核对输入材料'));
 assert.equal((await w.start(f.projectId,f.versionId,command)).runId,run.runId);assert.equal((await w.read(f.projectId,f.versionId)).deliveries.length,1);
 for(const field of ['tenantId','workspaceId','productId'])await assert.rejects(w.service.download(await scope({...f.binding,[field]:randomUUID()},{allowedActions:actions}),f.projectId,f.versionId,d.id,'docx'));
 await assert.rejects(w.service.approve(f.scope,f.projectId,f.versionId,d.id,cmd({manifestHash:d.manifest_hash},d.rev)),{code:'FORBIDDEN'});
});
test('R35 missing conversion capability keeps a downloadable DOCX and does not fake PDF',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await writingFixture(env,{chapters:1});await f.prepare();await f.finish();const w=createDeliveryWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,worker:settings}),p=await w.service.preview(f.scope,f.projectId,f.versionId);await w.start(f.projectId,f.versionId,cmd({fingerprint:p.fingerprint,formats:['docx','pdf'],mode:'draft'}));for(let i=0;i<6;i++)await w.tick('no-engine');const v=await w.read(f.projectId,f.versionId),d=v.deliveries[0];assert.equal(d.execution.state,'waiting_capability',JSON.stringify(d.execution));assert.equal(d.entries.length,1);assert.equal(d.entries[0].format,'docx');await assert.rejects(w.service.download(f.scope,f.projectId,f.versionId,d.id,'pdf'));assert.equal((await env.admin.query("SELECT count(*)::int n FROM execution.provider_calls WHERE provider='office'")).rows[0].n,0);
});
