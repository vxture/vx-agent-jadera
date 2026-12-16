import test from 'node:test';import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';import {fork} from 'node:child_process';import {once} from 'node:events';
import {r31Environment,cmd,actions} from './r31-fixtures.mjs';
import {syntheticServices} from './r33-fixtures.mjs';import {writingFixture,writingServices} from './r34-fixtures.mjs';
import {scope} from './database-fixtures.mjs';import {settings,command} from './r21-fixtures.mjs';
import {createTenderWorkflow} from '../dist/tender/workflow.js';import {METHOD} from '../dist/tender/rules.js';
import {createWritingWorkflow} from '../dist/writing/workflow.js';import {createDeliveryWorkflow} from '../dist/delivery/workflow.js';

async function until(work,accept,limit=80){for(let i=0;i<limit;i++){const value=await work();if(accept(value))return value;await new Promise(r=>setTimeout(r,20));}throw Error('Flow did not reach its expected state');}
async function wholeFlow(env,{unavailableTemplate=false}={}){
 const f=await env.fixture(),v=await f.setup();v.files=[await f.upload('必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。\n只描述拟实施的方法，不虚构企业资质。','轻量采购依据.md')];v.version.requirements.targetPages=4;
 if(unavailableTemplate){const template=await f.upload('Invalid ZIP, intentionally unavailable Office template','unavailable.docx','template');v.files.push(template);v.version.templateFileId=template.fileVersionId;v.version.pageFurniture.source='template';}
 const p=await f.start(v),services=syntheticServices(),tender=createTenderWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,services,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{}});
 await tender.start(p.projectId,p.versionId,{method:METHOD,autoConfirm:true,autoPlan:true},'0');
 const interpreted=await until(async()=>{await tender.tick('md-tender');return tender.read(p.projectId,p.versionId);},s=>!!s.baseline&&s.nodes.length>0);
 assert(interpreted.requirements.length>0);assert(interpreted.citations.length>0);assert.equal(services.calls.parse,0);
 const writingWire=writingServices({evidence:true}),writing=createWritingWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,services:writingWire,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{}});
 const state=await writing.read(p.projectId,p.versionId);await writing.start(p.projectId,p.versionId,cmd({autoAdopt:true,chapterKeys:[],handoffHash:state.handoff.hash},state.workflow?.rev??'0'));
 const written=await until(async()=>{await writing.tick('md-writing');return writing.read(p.projectId,p.versionId);},s=>s.execution?.state==='succeeded');
 const handoff=await writing.service.exportHandoff(f.scope,p.projectId,p.versionId);assert(handoff.ready,'Whole manuscript must be ready; no injected baseline, plan or adopted rows');
 const delivery=createDeliveryWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,worker:settings});
 return {...f,...p,tender,writing,delivery,interpreted,written,services,writingWire,original:v.files[0].fileVersionId};
}
async function start(f){const p=await f.delivery.service.preview(f.scope,f.projectId,f.versionId,'candidate','md');assert(p.canAssemble);return f.delivery.start(f.projectId,f.versionId,cmd({fingerprint:p.fingerprint,formats:['md'],mode:'candidate'}));}
async function finish(f){return until(async()=>{await f.delivery.tick('md-output');return f.delivery.read(f.projectId,f.versionId);},v=>v.deliveries[0]?.execution.state==='succeeded');}

test('Continuous source → analysis → requirements → plan → writing → Markdown with real isolated PG',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await wholeFlow(env),original=await f.files.read(f.scope,f.original),run=await start(f),v=await finish(f),d=v.deliveries[0];
 assert.equal(d.entries.length,1);assert.equal(d.entries[0].format,'md');assert.equal(d.audit.audit.contentVerified,true);assert.equal(d.status,'draft','Content completion must not impersonate formal physical approval');
 const download=await f.delivery.service.download(f.scope,f.projectId,f.versionId,d.id,'md'),text=download.bytes.toString('utf8');assert(text.includes('实施方案'));assert(text.includes('引用依据'));assert(text.includes('核验记录'));assert.equal(createHash('sha256').update(download.bytes).digest('hex'),d.entries[0].sha256);assert.equal(download.headers['content-type'],'text/markdown; charset=utf-8');
 assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.provider_calls WHERE run_id=$1',[run.runId])).rows[0].n,0);assert.equal((await f.files.read(f.scope,f.original)).sha256,original.sha256);
 await t.test('Duplicate starts and concurrent workers preserve the same immutable file',async()=>{const again=await start(f);assert.equal(again.runId,run.runId);await Promise.all([f.delivery.tick('a'),f.delivery.tick('b')]);const current=(await f.delivery.read(f.projectId,f.versionId)).deliveries;assert.equal(current.length,1);assert.equal(current[0].entries[0].file_version_id,d.entries[0].file_version_id);});
 await t.test('Tenant, workspace and product scopes cannot download another output',async()=>{for(const key of ['tenantId','workspaceId','productId']){const other=await scope({...f.binding,[key]:randomUUID()},{allowedActions:actions});await assert.rejects(f.delivery.service.download(other,f.projectId,f.versionId,d.id,'md'));}});
 await t.test('Unsupported mixed MD/PDF request is rejected without a conversion call',async()=>{const p=await f.delivery.service.preview(f.scope,f.projectId,f.versionId,'candidate','md');await assert.rejects(f.delivery.start(f.projectId,f.versionId,cmd({fingerprint:p.fingerprint,formats:['md','pdf'],mode:'candidate'})),{code:'CONTRACT_INVALID'});});
 await t.test('Late content changes mark old output stale and reject an old fingerprint',async()=>{const p=await f.delivery.service.preview(f.scope,f.projectId,f.versionId,'candidate','md'),w=await f.writing.read(f.projectId,f.versionId);await f.writing.service.lock(f.scope,f.projectId,f.versionId,cmd({chapterId:w.chapters[0].id,locked:true},w.chapters[0].rev));assert.equal((await f.delivery.read(f.projectId,f.versionId)).deliveries[0].status,'stale');await assert.rejects(f.delivery.start(f.projectId,f.versionId,cmd({fingerprint:p.fingerprint,formats:['md'],mode:'candidate'})),{code:'INPUT_STALE'});await f.delivery.service.download(f.scope,f.projectId,f.versionId,d.id,'md');});
 await t.test('An unavailable Office template cannot block standalone Markdown output',async()=>{const isolated=await wholeFlow(env,{unavailableTemplate:true});await assert.rejects(isolated.delivery.service.preview(isolated.scope,isolated.projectId,isolated.versionId,'candidate','docx'),{code:'DOCUMENT_FORMAT_INVALID'});await start(isolated);const output=(await finish(isolated)).deliveries[0];assert.equal(output.entries[0].format,'md');assert.equal(output.execution.calls.length,0);});
});

test('Markdown-only workers recover after actual process termination',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 for(const [stepKind,stopAt] of [['delivery_assemble','markdown_assembled'],['delivery_assemble','markdown_confirmed'],['delivery_assemble','result_durable'],['delivery_register','applied']])await t.test(stopAt,async()=>{
  const f=await wholeFlow(env),run=await start(f),child=fork(new URL('./r35-process.mjs',import.meta.url),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});t.after(()=>{if(child.exitCode===null)child.kill();});const message=once(child,'message');child.send({url:f.serviceUrl,binding:f.binding,oss:f.oss.origin,runId:run.runId,stepKind,stopAt});const [m]=await message;assert.equal(m.kind,'boundary',JSON.stringify(m));const exit=once(child,'exit');child.kill('SIGKILL');await exit;await new Promise(r=>setTimeout(r,2200));const v=await finish(f);assert.equal(v.deliveries.length,1);assert.equal(v.deliveries[0].entries.length,1);assert.equal(v.deliveries[0].entries[0].format,'md');assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.provider_calls WHERE run_id=$1',[run.runId])).rows[0].n,0);await env.closeFixtures();
 });
});

test('Markdown keeps a current source conflict and its handling note, then preserves it only in old snapshots after undo', {timeout:60000}, async t=>{
 const env=await r31Environment();
 t.after(()=>env.close());
 const f=await writingFixture(env,{chapters:1,requirementCount:2});
 const tender=await f.tender.read(f.projectId,f.versionId);
 const [first,second]=tender.requirements;
 const reason='评分口径冲突。测试稿暂按详细评分表，保留原文差异。';
 const relation=await f.tender.service.relate(f.scope,f.projectId,f.versionId,cmd({
  expectedRevision:tender.workflow.rev,relation:{from:first.id,to:second.id,kind:'conflict',reason}
 },tender.workflow.rev));
 const delivery=createDeliveryWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,worker:settings});
 const target={...f,delivery};
 const preview=await delivery.service.preview(f.scope,f.projectId,f.versionId,'draft','md');
 assert.equal(preview.snapshot.chapters.length,0);
 assert(preview.snapshot.diagnostics.some(d=>d.code==='SOURCE_CONFLICT'&&!d.blocking&&d.message.includes(reason)));
 await start(target);
 const output=(await finish(target)).deliveries[0];
 const download=()=>delivery.service.download(f.scope,f.projectId,f.versionId,output.id,'md');
 assert((await download()).bytes.toString('utf8').includes(reason));
 assert.equal(output.execution.calls.length,0);

 const current=await f.tender.read(f.projectId,f.versionId);
 await f.tender.service.relate(f.scope,f.projectId,f.versionId,cmd({
  expectedRevision:current.workflow.rev,undo:relation.relationId
 },current.workflow.rev));
 const updated=await delivery.service.preview(f.scope,f.projectId,f.versionId,'draft','md');
 assert(!updated.snapshot.diagnostics.some(d=>d.code==='SOURCE_CONFLICT'));
 assert.equal((await delivery.read(f.projectId,f.versionId)).deliveries[0].status,'stale');
 assert((await download()).bytes.toString('utf8').includes(reason));
});
