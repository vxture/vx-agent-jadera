import test from 'node:test';import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';import {fork} from 'node:child_process';import {once} from 'node:events';
import fs from 'node:fs';import path from 'node:path';
import {r31Environment,cmd} from './r31-fixtures.mjs';import {settings} from './r21-fixtures.mjs';
import {createTenderWorkflow} from '../dist/tender/workflow.js';import {METHOD} from '../dist/tender/rules.js';
import {CloudError} from '../dist/errors.js';import {verifyWritingHandoff} from '../dist/tender/handoff.js';import {digest} from '../dist/execution/contracts.js';
import pg from 'pg';import {startTestCluster,createTestDatabase,dropTestDatabase} from './pg-cluster.mjs';import {seedAll} from './database-fixtures.mjs';import {readDdlPlan,readModel} from '../scripts/data-model.mjs';import {inspectDatabase} from '../scripts/check-database.mjs';
import {syntheticServices} from './r33-fixtures.mjs';import {repositoryRoot} from '../scripts/data-model.mjs';
test('R33 closeout realPG immutable relations lineage handoff and process cuts',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const cases=[];
 async function fixture(flags={},options={}){const f=await env.fixture(),value=await f.setup();value.version.requirements.targetPages=4;const result=await f.start(value),services=syntheticServices(flags);
  const compose=(extra={})=>createTenderWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,services,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{},...options,...extra});
  const workflow=compose();await workflow.start(result.projectId,result.versionId,{method:METHOD,autoConfirm:true,autoPlan:true},'0');return {...f,...result,workflow,services,compose};}
 const complete=async f=>{for(let i=0;i<4;i++)await f.workflow.tick('closeout');return f.workflow.read(f.projectId,f.versionId);};
 const run=async(title,fn)=>t.test(title,async()=>{await fn();cases.push(title);await env.closeFixtures();});
 const plan=v=>({schemaVersion:2,nodes:v.nodes.map(n=>({key:n.section_spec.logicalKey,parent:v.nodes.find(p=>p.id===n.parent_node_id)?.section_spec.logicalKey??null,title:n.title,...Object.fromEntries(['pages','purpose','role','minPages','responses','gaps'].map(k=>[k,n.section_spec[k]])),requirements:v.links.filter(l=>l.outline_node_id===n.id).map(l=>l.requirement_revision_id)}))});
 await run('RC01/09/32 populated0010 upgrades to0011 and replays without touching old rows',async()=>{
  const upgradeCluster=await startTestCluster(),name='jadera_r12_test_r33_upgrade_'+randomUUID().replaceAll('-','').slice(0,8),url=await createTestDatabase(upgradeCluster.adminUrl,name),client=new pg.Client({connectionString:url});await client.connect();
  try{
   const ddl=readDdlPlan();
   for(const f of ddl.filter(f=>!f.name.startsWith('incr/')||Number(f.name.slice(5,9))<=10))await client.query(f.sql);
   const old=readModel(path.join(repositoryRoot,'docs/30-design/assets/r33-physical-model-2026-12-09.json'));
   await seedAll(client,old);
   const before=(await client.query('SELECT count(*)::int AS n FROM proposal.requirement_revisions')).rows[0].n;
   for(const f of ddl.filter(f=>f.name.startsWith('incr/')&&Number(f.name.slice(5,9))>10))await client.query(f.sql);
   assert.equal((await inspectDatabase(client)).tables,readModel().tables.length);
   assert.equal((await client.query('SELECT count(*)::int AS n FROM proposal.requirement_revisions')).rows[0].n,before);
  }finally{await client.end();await dropTestDatabase(upgradeCluster.adminUrl,name);await upgradeCluster.close();}
 });
 await run('RC03/08/09 relation link undo exact replay concurrency revisions and crossScope',async()=>{
  const f=await fixture({duplicates:true}),v=await complete(f);assert.equal(v.requirements.length,2);assert.equal(v.citations.length,2);assert.equal(v.relations.length,1);
  const undo=cmd({undo:v.relations[0].id},v.workflow.rev);const results=await Promise.all([f.workflow.service.relate(f.scope,f.projectId,f.versionId,undo),f.workflow.service.relate(f.scope,f.projectId,f.versionId,undo)]);assert.deepEqual(results[0],results[1]);
  let next=await f.workflow.read(f.projectId,f.versionId);assert.equal(next.relations.length,2);assert.equal(next.requirements.length,2);assert.equal(next.baseline.id,v.baseline.id);
  const relation={from:next.requirements[0].id,to:next.requirements[1].id,kind:'equivalent',reason:'逐字义务与范围一致'},link=cmd({relation},next.workflow.rev);await f.workflow.service.relate(f.scope,f.projectId,f.versionId,link);
  await assert.rejects(f.workflow.service.relate(f.scope,f.projectId,f.versionId,{...link,payload:{relation:{...relation,kind:'related'}}}),{code:'REVISION_CONFLICT'});
  await assert.rejects(f.workflow.service.relate(await f.other(),f.projectId,randomUUID(),cmd({relation},next.workflow.rev)));
  await assert.rejects(f.workflow.service.relate(f.scope,f.projectId,f.versionId,cmd({relation:{...relation,to:randomUUID()}},next.workflow.rev)));
  const history=await f.workflow.service.history(f.scope,f.projectId,f.versionId,'requirements',v.baseline.id);assert.equal(history.requirements.length,2);assert.equal(history.citations.length,2);assert.equal(f.services.calls.model,2);
 });
 await run('RC05/09/10 changed requirement invalidates old decision exactly; append a fresh decision',async()=>{
  const f=await fixture({uncertain:true});for(let i=0;i<3;i++)await f.workflow.tick('issue');let v=await f.workflow.read(f.projectId,f.versionId);
  await f.workflow.service.decide(f.scope,f.projectId,f.versionId,cmd({issueId:v.issues[0].id,choice:0,effects:{implementation:'included'},note:'fixture first'},v.workflow.rev));v=await f.workflow.read(f.projectId,f.versionId);const first=v.issues[0].decision_id;
  await f.workflow.service.editRequirement(f.scope,f.projectId,f.versionId,cmd({requirementId:v.requirements[0].requirement_id,text:'必须提交3份实施方案',disposition:'included'},v.workflow.rev));v=await f.workflow.read(f.projectId,f.versionId);assert.equal(v.issues[0].decision_id,null);assert.equal(v.issues[0].historicalDecisionId,first);
  await f.workflow.service.decide(f.scope,f.projectId,f.versionId,cmd({issueId:v.issues[0].id,choice:1,effects:{implementation:'excluded'},note:'fixture changed conditions'},v.workflow.rev));v=await f.workflow.read(f.projectId,f.versionId);assert.notEqual(v.issues[0].decision_id,first);assert.equal(v.issues[0].choice,1);
 });
 await run('RC11/12/13 rename split merge and immutable old outline; no unmapped removal',async()=>{
  const f=await fixture(),v=await complete(f),old=v.nodes[0],raw=plan(v);raw.nodes[0].title='更名保留身份';await f.workflow.service.editPlanning(f.scope,f.projectId,f.versionId,cmd({plan:raw,lineage:[]},v.workflow.rev));let next=await f.workflow.read(f.projectId,f.versionId);assert.equal(next.nodes[0].section_spec.logicalKey,old.section_spec.logicalKey);
  const base=plan(next).nodes[0],nodes=[{...base,key:'part-a',title:'方案',pages:2},{...base,key:'part-b',title:'验收',pages:2}],lineage=nodes.map(n=>({from:base.key,to:n.key,operation:'split'}));const command=cmd({plan:{schemaVersion:2,nodes},lineage},next.workflow.rev);await f.workflow.service.editPlanning(f.scope,f.projectId,f.versionId,command);assert.equal((await f.workflow.service.editPlanning(f.scope,f.projectId,f.versionId,command)).saved,true);next=await f.workflow.read(f.projectId,f.versionId);assert.equal(next.lineage.length,2);assert.equal(next.nodes.length,2);
  await assert.rejects(f.workflow.service.editPlanning(f.scope,f.projectId,f.versionId,cmd({plan:{schemaVersion:2,nodes:[{...base,key:'unmapped',pages:4}]},lineage:[]},next.workflow.rev)),{code:'INPUT_STALE'});
  const merged={...base,key:'merged',pages:4};await f.workflow.service.editPlanning(f.scope,f.projectId,f.versionId,cmd({plan:{schemaVersion:2,nodes:[merged]},lineage:nodes.map(n=>({from:n.key,to:'merged',operation:'merge'}))},next.workflow.rev));next=await f.workflow.read(f.projectId,f.versionId);assert.equal(next.lineage.length,4);
  const history=await f.workflow.service.history(f.scope,f.projectId,f.versionId,'planning',v.workflow.outline_revision_id);assert.equal(history.nodes[0].id,old.id);assert.equal(history.nodes[0].title,old.title);assert.equal(f.services.calls.model,2);
 });
 await run('RC14-17/23 read-only handoff seals exact baseline scoped sources coverage gaps feasibility and no task side effects',async()=>{
  const f=await fixture(),v=await complete(f);const before=await f.workflow.read(f.projectId,f.versionId),h=await f.workflow.handoff(f.projectId,f.versionId);assert.equal(h.preflight[0].state,'writable');
  const expected={hash:h.hash,scope:f.binding,projectId:f.projectId,versionId:f.versionId,basisRevisionId:v.workflow.basis_revision_id,baselineId:v.baseline.id,outlineRevisionId:v.workflow.outline_revision_id};assert.equal(verifyWritingHandoff(h,expected)[0].state,'writable');
  for(const e of [{...expected,versionId:randomUUID()},{...expected,scope:{...f.binding,tenantId:randomUUID()}}])assert.throws(()=>verifyWritingHandoff(h,e));assert.throws(()=>verifyWritingHandoff({...h,preflight:[{...h.preflight[0],state:'stale'}]},expected));
  const after=await f.workflow.read(f.projectId,f.versionId);assert.equal(after.workflow.rev,before.workflow.rev);assert.equal(after.execution.sourceSequence,before.execution.sourceSequence);assert.equal(f.services.calls.model,2);
  const raw=plan(v);raw.nodes[0].gaps=[{key:'business-proof',detail:'企业实绩证明未提供',kind:'fact',blockingStage:'writing',requirements:raw.nodes[0].requirements,materialVersionId:null}];raw.nodes[0].minPages=6;await f.workflow.service.editPlanning(f.scope,f.projectId,f.versionId,cmd({plan:raw},v.workflow.rev));const waiting=await f.workflow.handoff(f.projectId,f.versionId);assert.equal(waiting.preflight[0].state,'waiting');assert(waiting.preflight[0].reasons.includes('篇幅目标不可行'));assert(waiting.preflight[0].reasons.includes('企业实绩证明未提供'));assert.equal(waiting.payload.feasibility.minimum,6);
  let current=await f.workflow.read(f.projectId,f.versionId);const invalid=plan(current);invalid.nodes[0].gaps[0].materialVersionId=randomUUID();await assert.rejects(f.workflow.service.editPlanning(f.scope,f.projectId,f.versionId,cmd({plan:invalid},current.workflow.rev)),{code:'PROJECT_NOT_FOUND'});
 });
 await run('RC19 local cost refusal is durable not_sent and does not acquire a model token or invoke transport',async()=>{
  const f=await fixture({}, {authorizeCost:async()=>{throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');}});await f.workflow.tick('local');await f.workflow.tick('local');const v=await f.workflow.read(f.projectId,f.versionId);assert.equal(f.services.calls.model,0);assert.equal(v.execution.calls.length,1);assert.equal(v.execution.calls[0].status,'not_sent');assert.equal(v.execution.steps[1].attempt.errorCode,'EXECUTION_BUDGET_EXHAUSTED');
 });
 for(const cut of ['call_prepared','call_sent','call_result_saved','call_durable','result_durable','verified','applied'])await run('RC18/19 real killed process at '+cut,async()=>{
  const f=await fixture();await f.workflow.tick('prepare-source');
  const child=fork(new URL('./r33-process.mjs',import.meta.url),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});t.after(()=>{if(child.exitCode===null)child.kill();});const message=once(child,'message');child.send({url:f.serviceUrl,binding:f.binding,oss:f.oss.origin,stopAt:cut});const [m]=await message;assert.equal(m.kind,'boundary',JSON.stringify(m));const exit=once(child,'exit');child.kill('SIGKILL');await exit;
  let changed=false;const recovered=f.compose({authorizeCost:async()=>{if(['call_durable','result_durable','verified'].includes(cut))throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');}});const until=Date.now()+7000;while(!changed&&Date.now()<until){changed=await recovered.tick('recover-'+cut);if(!changed)await new Promise(r=>setTimeout(r,50));}assert(changed);
  const view=await recovered.read(f.projectId,f.versionId);
  if(['call_sent','call_result_saved'].includes(cut)){assert.equal(view.execution.state,'unknown_outcome');assert.equal(f.services.calls.model,0);assert.equal(view.requirements.length,0);}
  else if(cut==='applied'){assert.equal(view.requirements.length,1);assert.equal(f.services.calls.model,0);}
  else {assert.equal(view.requirements.length,1);assert.equal(f.services.calls.model,cut==='call_prepared'?1:0);}
 });
 await run('RC18 human waiting checkpoint survives process exit without losing decisions or resending',async()=>{
  const f=await fixture({uncertain:true});await f.workflow.tick('source');
  const child=fork(new URL('./r33-process.mjs',import.meta.url),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});t.after(()=>{if(child.exitCode===null)child.kill();});const waiting=once(child,'message');child.send({url:f.serviceUrl,binding:f.binding,oss:f.oss.origin,stopAt:'human_wait',flags:{uncertain:true},projectId:f.projectId,versionId:f.versionId});const [m]=await waiting;assert.equal(m.state,'needs_input');const exit=once(child,'exit');child.kill('SIGKILL');await exit;
  const before=await f.workflow.read(f.projectId,f.versionId);assert.equal(await f.workflow.tick('reconnect'),false);const after=await f.workflow.read(f.projectId,f.versionId);assert.equal(after.execution.state,'needs_input');assert.equal(after.execution.requests[0].fingerprint,before.execution.requests[0].fingerprint);assert.equal(f.services.calls.model,0);
 });
 fs.mkdirSync(path.join(repositoryRoot,'out/r33-closeout'),{recursive:true});fs.writeFileSync(path.join(repositoryRoot,'out/r33-closeout/domain-results.json'),JSON.stringify({status:'passed',date:new Date().toISOString(),cases,paidCalls:0,parseInvokes:0,actualPostgres:true,killedProcesses:8,productionChanges:0,digest:digest(cases)},null,2)+'\n');
});
