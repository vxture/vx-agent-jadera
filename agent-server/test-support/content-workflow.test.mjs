import pg from 'pg';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {r31Environment,cmd} from './r31-fixtures.mjs';
import {syntheticServices} from './r33-fixtures.mjs';
import {writingServices} from './r34-fixtures.mjs';
import {settings} from './r21-fixtures.mjs';
import {createContentWorkflow} from '../dist/content/workflow.js';
import {createTenderWorkflow} from '../dist/tender/workflow.js';
import {createWritingWorkflow,writingRegistry} from '../dist/writing/workflow.js';
import {createDeliveryWorkflow} from '../dist/delivery/workflow.js';
import {METHOD,textHash} from '../dist/tender/rules.js';
import {scope} from './database-fixtures.mjs';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {collaborationSources,collaborationResponse} from './collaboration-fixtures.mjs';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createExecutionRepository,first,insert,rows} from '../dist/execution/repository.js';
import {CloudError,TransactionRollbackConflict} from '../dist/errors.js';

export async function contentFixture(env,overrides={}){
 const f=await env.fixture(),setup=await f.setup();setup.version.requirements.targetPages=4;setup.files=[await f.upload('必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。\n只描述拟实施方法，不虚构企业资质。'+(overrides.mixed?'\n须提供营业执照复印件':''),'Content-source.md')];
 if(overrides.mixed)setup.version.bidder='合成测试企业';
 if(overrides.collaboration){setup.version.bidder='合成测试企业';setup.version.requirements.targetPages=8;setup.files=[await f.upload(collaborationSources[overrides.collaboration],'Collaboration-source.md')];}
 if(overrides.sourceText)setup.files=[await f.upload(overrides.sourceText,'Content-source.md')];
 const project=await f.start(setup),tender=syntheticServices(),writing=writingServices({evidence:true}),calls=[];
 const services={...tender,atlas:async(...args)=>{const input=JSON.parse(args[0].messages[1].content),compose=!!input.content||Array.isArray(input.evidence);calls.push({writing:compose,requestId:args[0].requestId});const response=await (compose?writing:tender).atlas(...args);if(overrides.collaboration&&!compose&&!input.sourceEvidence)return collaborationResponse(input,response,overrides.collaboration);if(!overrides.mixed||compose||input.sourceEvidence)return response;const body=JSON.parse(response.message.content);
  if(input.units){const source=input.units.find(u=>u.text.includes('营业执照'));assert(source);body.requirements.push({key:'qualification',text:'须提供营业执照复印件',category:'qualification',scope:'included',citations:[{unitId:source.id,quote:'须提供营业执照复印件'}]});}
  else if(body.nodes){const node=body.nodes[0],proof=input.requirements.filter(r=>r.category==='qualification').map(r=>r.id),technical=input.requirements.filter(r=>r.category!=='qualification').map(r=>r.id);body.nodes=[{...node,requirements:technical,pages:input.targetPages-1,responses:node.responses.filter(r=>technical.includes(r.requirementId))},{...node,key:'qualification',title:'资格证明',requirements:proof,pages:1,responses:proof.map(requirementId=>({requirementId,kind:'proof',detail:'提交真实营业执照复印件并核对主体有效性'}))}];}
  return {...response,message:{...response.message,content:JSON.stringify(body)}};}};
 const options={persistence:f.persistence,files:f.files,getScope:f.getScope,services,endpointCode:'fixture',providerVersion:'content-1',purpose:'acceptance',budget:{calls:40,input:1000000,output:100000,providers:{atlas:39,runos:1}},worker:{...settings,retryBaseMs:10},authorizeCost:async()=>{},...overrides};
 const workflow=()=>createContentWorkflow(options);
 return {...f,...project,calls,options,workflow,tender,writing};
}
async function tickUntil(f,accept,limit=100){let last;for(let i=0;i<limit;i++){await f.workflow().tick('content-test');const v=await f.workflow().read(f.projectId,f.versionId);last=v;if(accept(v))return v;await new Promise(r=>setTimeout(r,35));}throw Error('Content target did not reach expected state: '+JSON.stringify({execution:last.execution,child:last.childExecution,waiting:last.waiting}));}

test('Plan620 source to MD uses durable parent and original stage workflows',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env),first=await f.workflow().read(f.projectId,f.versionId);
 const start=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:first.fingerprint}));
 const duplicate=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:first.fingerprint}));assert.equal(start.runId,duplicate.runId);
 const changedPolicy=createContentWorkflow({...f.options,providerVersion:'content-2'});
 await assert.rejects(changedPolicy.start(f.projectId,f.versionId,cmd({fingerprint:first.fingerprint})),{code:'REVISION_CONFLICT'});
 const widenedBudget=createContentWorkflow({...f.options,budget:{...f.options.budget,calls:41,providers:{atlas:40,runos:1}}});
 await assert.rejects(widenedBudget.start(f.projectId,f.versionId,cmd({fingerprint:first.fingerprint})),{code:'REVISION_CONFLICT'});
 assert.equal((await f.workflow().read(f.projectId,f.versionId)).budget.calls,40);assert.equal(f.calls.length,0);
 const result=await tickUntil(f,v=>v.execution?.state==='succeeded');assert.equal(result.deliveries.length,1);assert.equal(result.deliveries[0].status,'draft');assert.equal(result.execution.completed,3);assert.deepEqual(Object.keys(result.stageFacts),['analysis','requirements','planning','writing','layout','export']);for(const stage of ['analysis','requirements','planning','writing','export'])assert.equal(result.stageFacts[stage].state,'available');assert.equal(result.stageFacts.layout.state,'pending','MD completion does not claim physical layout is verified');
 const children=(await env.admin.query('SELECT id FROM execution.runs WHERE content_parent_run_id=$1',[start.runId])).rows;assert.equal(children.length,3);
 assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.provider_calls WHERE run_id=$1',[start.runId])).rows[0].n,0);
 assert(f.calls.length>0);assert.equal(new Set(f.calls.map(c=>c.requestId)).size,f.calls.length);
 await t.test('same target progress is protected by tenant, workspace and product',async()=>{for(const key of ['tenantId','workspaceId','productId']){const other=await scope({...f.binding,[key]:randomUUID()},{allowedActions:f.scope.allowedActions});const wrong=createContentWorkflow({...f.options,getScope:async()=>other});await assert.rejects(wrong.read(f.projectId,f.versionId));}});
 await t.test('restart by recreating service closures does not duplicate child runs or model calls',async()=>{const before=f.calls.length;await Promise.all([f.workflow().tick('content-a'),f.workflow().tick('content-b')]);const view=await f.workflow().read(f.projectId,f.versionId);assert.equal(view.execution.runId,start.runId);assert.equal(view.deliveries.length,1);assert.equal(f.calls.length,before);});
});

test('A manually exported draft cannot close the content goal in place of the reviewed Markdown',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await contentFixture(env),workflow=f.workflow(),first=await workflow.read(f.projectId,f.versionId);
 const start=await workflow.start(f.projectId,f.versionId,cmd({fingerprint:first.fingerprint}));
 await tickUntil(f,view=>view.execution?.completed===2);

 const delivery=createDeliveryWorkflow(f.options);
 const preview=await delivery.service.preview(f.scope,f.projectId,f.versionId,'draft','md');
 const draft=await delivery.start(f.projectId,f.versionId,cmd({fingerprint:preview.fingerprint,mode:'draft',formats:['md']}));
 await delivery.tick('manual-draft-assemble');
 await delivery.tick('manual-draft-register');
 const [prior]=(await delivery.read(f.projectId,f.versionId)).deliveries;
 assert.equal(prior.execution.runId,draft.runId);
 assert.equal(prior.execution.state,'succeeded');
 assert.equal(prior.audit.audit.contentVerified,false);

 const result=await tickUntil(f,view=>view.execution?.state==='succeeded');
 assert.equal(result.execution.runId,start.runId);
 const exports=(await delivery.read(f.projectId,f.versionId)).deliveries;
 assert.equal(exports.length,2,'The earlier draft and reviewed export must be separate');
 const [reviewed,historical]=exports;
 assert.equal(historical.id,prior.id);
 assert.equal(reviewed.audit.audit.contentVerified,true);
 const file=await delivery.service.download(f.scope,f.projectId,f.versionId,reviewed.id,'md');
 assert.match(file.bytes.toString('utf8'),/^> 内容校核稿：/m);
 assert.equal(createHash('sha256').update(file.bytes).digest('hex'),reviewed.entries[0].sha256);
});

test('An unresolved delivery condition leaves the automatic Markdown export as a draft',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await contentFixture(env),workflow=f.workflow(),first=await workflow.read(f.projectId,f.versionId);
 const {atlas}=f.options.services;
 f.options.services.atlas=async(...args)=>{
  const response=await atlas(...args),body=JSON.parse(response.message.content);
  if(!body.nodes)return response;
  const node=body.nodes[0];
  node.gaps=[{key:'release-proof',kind:'fact',detail:'交付验收证明尚待提供',blockingStage:'release',requirements:node.requirements,materialVersionId:null}];
  return {...response,message:{...response.message,content:JSON.stringify(body)}};
 };
 await workflow.start(f.projectId,f.versionId,cmd({fingerprint:first.fingerprint}));
 const end=await tickUntil(f,view=>['needs_input','succeeded'].includes(view.execution?.state));
 const [draft]=(await createDeliveryWorkflow(f.options).read(f.projectId,f.versionId)).deliveries;
 assert.equal(draft.audit.audit.contentVerified,false);
 assert(draft.audit.audit.diagnostics.some(item=>item.code==='RELEASE_GAP'&&item.blocking));
 assert.equal(end.execution.state,'needs_input');
 assert.equal(end.execution.completed,2);
});

test('A capped legacy child resumes the original content goal and exports Markdown after explicit retry',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await contentFixture(env),v=await f.workflow().read(f.projectId,f.versionId);
 const {atlas}=f.options.services;
 f.options.services.atlas=async(input,...args)=>{
  const output=await atlas(input,...args);
  return input.maxTokens===2048&&JSON.parse(input.messages[1].content).units?{...output,finishReason:'length'}:output;
 };
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));
 const child=await tickUntil(f,s=>!!s.childExecution?.runId);
 await f.persistence.transaction(await f.getScope(),'execution.control',async tx=>{
  const run=await first(tx,'exReadRun',[child.childExecution.runId]),goal=await first(tx,'exGoal',[run.goal_id]);
  const prior=await first(tx,'exReadGrant',[goal.authorization_id]);
  const legacy={calls:5,input:65536,output:8192,providers:{atlas:4,runos:1}};
  const grant=await insert(tx,'authorization',run.project_id,{goal_id:goal.id,subject_kind:prior.subject_kind,
   subject_ref:prior.subject_ref,requested_by_kind:prior.requested_by_kind,requested_by_ref:prior.requested_by_ref,
   actions:prior.actions,resources:{...prior.resources,callBudget:legacy},policy_revision:prior.policy_revision,
   expires_at:prior.expires_at.toISOString()});
  await rows(tx,'exSetAuthorization',[goal.id,grant.id]);
 });
 const blocked=await tickUntil(f,s=>s.execution?.state==='needs_input'&&s.childExecution?.state==='failed');
 assert.equal(blocked.tenderOutputCanRetry,true);
 assert.equal(blocked.evidenceRequests.length,0);
 const failed=blocked.childExecution.steps.find(step=>step.state==='failed');
 const key=randomUUID(),tender=createTenderWorkflow(f.options);
 await tender.control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,
  expectedRevision:blocked.childExecution.revision,operation:'retrySelected',
  payload:{runId:blocked.childExecution.runId,stepIds:[failed.stepId]}});
 const result=await tickUntil(f,s=>s.execution?.state==='succeeded');
 assert.equal(result.execution.runId,root.runId);
 assert.equal(result.deliveries.length,1);
 assert(result.deliveries[0].entries[0].bytes>0);
 assert.equal(new Set(f.calls.map(call=>call.requestId)).size,f.calls.length);
});

test('Explicit continuation restores the authorized writing child without restarting the content goal', {timeout:90000}, async t=>{
 const env=await r31Environment();
 t.after(()=>env.close());
 const f=await contentFixture(env), initial=await f.workflow().read(f.projectId,f.versionId);
 const token=f.options.services.token;
 let authorizationAvailable=false;
 f.options.services.token=async(...args)=>{
  if(!authorizationAvailable&&f.calls.length===2)throw new CloudError('AUTH_EXPIRED');
  return token(...args);
 };
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 const waiting=await tickUntil(f,v=>v.execution?.state==='needs_input'&&v.childExecution?.state==='authorization_required');
 assert.equal(waiting.stage,'writing-review');
 assert.equal(waiting.requiresExecutionAuthorization,true);
 const child=waiting.childExecution.runId;
 const blocked=waiting.childExecution.calls.find(call=>call.status==='not_sent');
 assert(blocked);
 assert.equal(f.calls.length,2);
 assert.equal(await f.workflow().pending(),false);

 authorizationAvailable=true;
 const key=randomUUID();
 const command={schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:waiting.execution.revision,
  operation:'resume',payload:{runId:root.runId}};
 await f.workflow().control(f.projectId,f.versionId,command);
 const requeued=await f.workflow().read(f.projectId,f.versionId);
 assert.equal(requeued.childExecution.runId,child);
 assert.equal(requeued.childExecution.state,'queued');
 assert.equal(requeued.requiresExecutionAuthorization,false);
 await f.workflow().control(f.projectId,f.versionId,command);
 const finished=await tickUntil(f,v=>v.execution?.state==='succeeded');
 const writing=await createWritingWorkflow({...f.options,budget:{calls:20,input:1000000,output:32000,providers:{atlas:20,runos:0}}}).read(f.projectId,f.versionId);
 assert.equal(writing.execution.runId,child);
 assert.equal(finished.execution.runId,root.runId);
 assert.equal(f.calls.length,5);
 assert.equal(new Set(f.calls.map(call=>call.requestId)).size,5);
 assert(writing.execution.calls.some(call=>call.id===blocked.id&&call.status==='not_sent'));
 assert.equal(finished.deliveries.length,1);
 assert(Number(finished.deliveries[0].entries[0].bytes)>0);
});

test('A capped Atlas plan uses adopted requirements and reaches Markdown without a second plan call',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await contentFixture(env),initial=await f.workflow().read(f.projectId,f.versionId);
 const atlas=f.options.services.atlas;
 let plans=0;
 f.options.services.atlas=async(input,...args)=>{
  const context=JSON.parse(input.messages[1].content),response=await atlas(input,...args);
  if(!context.targetPages||context.content||context.evidence)return response;
  plans++;
  return {...response,finishReason:'length',message:{role:'assistant',content:'{"nodes":['}};
 };
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 const finished=await tickUntil(f,v=>v.execution?.state==='succeeded');
 assert.equal(finished.execution.runId,root.runId);
 assert.equal(plans,1);
 assert.equal(finished.stageFacts.planning.state,'available');
 assert.equal(finished.deliveries.length,1);
 assert(finished.deliveries[0].entries[0].bytes>0);
 const original=await createTenderWorkflow(f.options).read(f.projectId,f.versionId);
 assert.equal(original.nodes[0].section_spec.logicalKey,'technical');
 assert.equal(original.history.outlines[0].coverage_summary.budgetReconciliation.kind,'baseline_after_output_limit');
 assert.equal(original.links[0].requirement_revision_id,original.requirements[0].id);
 assert.equal(original.nodes[0].section_spec.gaps.length,0);
});

test('Plan620 missing qualification stops only dependent units and exposes grouped input',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env,{mixed:true}),v=await f.workflow().read(f.projectId,f.versionId);await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));
 const end=await tickUntil(f,s=>s.execution?.state==='needs_input');
 assert.equal(end.evidenceRequests.length,1);assert.equal(end.evidenceRequests[0].title,'资格证明');
 const adopted=await env.admin.query('SELECT count(*)::int n FROM proposal.writing_adoptions WHERE project_id=$1',[f.projectId]);assert(adopted.rows[0].n>=1,'Independent technical chapter is adopted');
 const wrong=await env.admin.query("SELECT count(*)::int n FROM proposal.writing_candidates c JOIN proposal.writing_bindings b ON b.chapter_id=c.chapter_id WHERE c.project_id=$1 AND b.logical_key='qualification'",[f.projectId]);assert.equal(wrong.rows[0].n,0);
 const calls=f.calls.length;for(let i=0;i<8;i++)await f.workflow().tick('no-auto-choice');assert.equal(f.calls.length,calls,'No repeated AI requests while input is missing');
});

test('Plan640 confirmed material resumes the same parent; upload alone does not resolve proof',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env,{mixed:true}),v=await f.workflow().read(f.projectId,f.versionId);
 const states=[],diagnostic=createPostgresPersistence({connectionString:f.serviceUrl,max:8,observeFailure:code=>{states.push(code);}});t.after(()=>diagnostic.close());f.options.persistence=diagnostic;
 const parent=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));await tickUntil(f,s=>s.execution?.state==='needs_input');
 const writing=createWritingWorkflow({...f.options,budget:undefined}),before=await writing.read(f.projectId,f.versionId),retained=before.adoptions.map(a=>a.id),calls=f.calls.length;
 const quote='合成测试企业营业执照为合成开发验收材料，仅用于验证流程。',asset=await f.upload(quote,'qualification-fixture.md','asset');
 const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:f.value.version,files:[...f.value.files,asset]});await f.service.commit(f.scope,cmd({preview}));
 for(let i=0;i<3;i++)await f.workflow().tick('uploaded-only');assert.equal(f.calls.length,calls);assert.equal((await f.workflow().read(f.projectId,f.versionId)).evidenceRequests.length,1);
 const state=await writing.read(f.projectId,f.versionId),command=cmd({fileVersionId:asset.fileVersionId,kind:'enterprise',subject:f.value.version.bidder,quote,requirements:state.allEvidenceRequests[0].requirements,validUntil:null},state.workflow.rev);
 let attempts=0;
 const rollbackOnce={...diagnostic,transaction:(scope,action,work)=>diagnostic.transaction(scope,action,async tx=>{
  const result=await work(tx);
  if(action==='project.write'&&++attempts===1)throw new TransactionRollbackConflict();
  return result;
 })};
 const factWriter=createWritingWorkflow({...f.options,persistence:rollbackOnce,budget:undefined});
 const saved=await factWriter.service.fact(f.scope,f.projectId,f.versionId,command);
 assert.equal(attempts,2);
 const repeated=await writing.service.fact(f.scope,f.projectId,f.versionId,command);
 assert.equal(repeated.factId,saved.factId);
 assert.equal(await f.workflow().pending(),true,'Confirmed evidence must be discoverable without an active child or a retained wake token');
 const competition=await Promise.allSettled(Array.from({length:8},(_,i)=>f.workflow().tick('evidence-'+i)));assert.deepEqual(competition.filter(r=>r.status==='rejected'),[]);console.log('CONTINUATION_COMPETITION',JSON.stringify({workers:8,knownRollbackConflicts:states.filter(code=>code==='40P01').length}));
 const end=await tickUntil(f,s=>s.execution?.state==='succeeded');assert.equal(end.execution.runId,parent.runId);assert.equal(end.evidenceRequests.length,0);
 const final=await writing.read(f.projectId,f.versionId);assert(retained.every(id=>final.adoptions.some(a=>a.id===id)));assert.equal(final.facts.length,1);assert.equal(f.calls.length-calls,3,'Only newly unlocked generation/review plus final review');
 assert.equal(new Set(f.calls.map(c=>c.requestId)).size,f.calls.length);assert(end.deliveries.some(d=>d.status!=='stale'));
});

test('Plan640 confirmed evidence cannot override pause, cancellation or unknown transport',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 for(const mode of ['pause','cancel','unknown'])await t.test(mode,async()=>{
  const f=await contentFixture(env,{mixed:true});
  if(mode==='unknown'){const original=f.options.services.atlas;f.options.services={...f.options.services,atlas:async(...args)=>{const input=JSON.parse(args[0].messages[1].content);if(input.content||Array.isArray(input.evidence)){f.calls.push({requestId:args[0].requestId});throw Error('Synthetic response lost after dispatch');}return original(...args);}};}
  let v=await f.workflow().read(f.projectId,f.versionId);await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));v=await tickUntil(f,s=>s.execution?.state==='needs_input');
  if(mode!=='unknown'){const key=randomUUID();await f.workflow().control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:v.execution.revision,operation:mode,payload:{runId:v.execution.runId}});}
  const quote='合成测试企业营业执照，仅用于隔离开发验收。',asset=await f.upload(quote,'guard-fixture.md','asset'),preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:f.value.version,files:[...f.value.files,asset]});await f.service.commit(f.scope,cmd({preview}));
  const writing=createWritingWorkflow({...f.options,budget:undefined}),state=await writing.read(f.projectId,f.versionId);await writing.service.fact(f.scope,f.projectId,f.versionId,cmd({fileVersionId:asset.fileVersionId,kind:'enterprise',subject:f.value.version.bidder,quote,requirements:state.allEvidenceRequests[0].requirements,validUntil:null},state.workflow.rev));
  const calls=f.calls.length;for(let i=0;i<4;i++)await f.workflow().tick('guard-'+mode);assert.equal(f.calls.length,calls);assert.equal((await f.workflow().read(f.projectId,f.versionId)).execution.state,mode==='pause'?'paused':mode==='cancel'?'cancelled':'needs_input');
 });
});

test('Plan630 completed partial writing retains adopted results and continues the full version',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env,{mixed:true});
 const tender=createTenderWorkflow(f.options);await tender.start(f.projectId,f.versionId,{method:METHOD,autoConfirm:true,autoPlan:true},'0');
 for(let i=0;i<10;i++){await tender.tick('partial-analysis');if((await tender.read(f.projectId,f.versionId)).nodes.length)break;}
 let source=await tender.read(f.projectId,f.versionId);const base=source.nodes.find(n=>n.section_spec.logicalKey!=='qualification'),proof=source.nodes.find(n=>n.section_spec.logicalKey==='qualification');assert(base&&proof);
 const node=(n,key,title,pages)=>({key,title,pages,parent:null,role:'content',purpose:n.section_spec.purpose,minPages:1,requirements:n.section_spec.responses.map(r=>r.requirementId),responses:n.section_spec.responses.map(r=>({...r,detail:r.detail+'；'+title+'负责本节措施核对'})),gaps:[]});
 await tender.service.editPlanning(f.scope,f.projectId,f.versionId,cmd({plan:{schemaVersion:2,nodes:[node(base,'technical-first','技术方案一',1),node(base,'technical-extra','技术方案二',2),node(proof,'qualification','资格证明',1)]},lineage:['technical-first','technical-extra'].map(to=>({from:base.section_spec.logicalKey,to,operation:'split'}))},source.workflow.rev));
 const writing=createWritingWorkflow({...f.options,budget:undefined});let view=await writing.read(f.projectId,f.versionId);await writing.start(f.projectId,f.versionId,cmd({autoAdopt:true,chapterKeys:['technical-first'],handoffHash:view.handoff.hash},view.workflow?.rev??'0'));
 for(let i=0;i<15;i++){await writing.tick('partial-write');view=await writing.read(f.projectId,f.versionId);if(view.execution?.state==='succeeded')break;}
 assert.equal(view.execution.state,'succeeded');const oldRun=view.execution.runId,oldAdoption=view.adoptions[0];assert(oldAdoption);
 assert.equal(view.evidenceRequests.length,0);assert.equal(view.allEvidenceRequests.length,1);assert.equal(view.fullWaiting.length,1);
 const before=f.calls.length,initial=await f.workflow().read(f.projectId,f.versionId);assert.equal(initial.evidenceRequests[0].title,'资格证明');
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint})),end=await tickUntil(f,s=>s.execution?.state==='needs_input');
 view=await writing.read(f.projectId,f.versionId);assert.notEqual(view.execution.runId,oldRun);assert.equal(view.adoptions.filter(a=>a.id===oldAdoption.id).length,1);assert.equal(view.workflow.handoff_hash,view.handoff.hash);assert.deepEqual(view.workflow.policy.chapterKeys,[]);
 assert.equal(f.calls.length-before,2,'Only the second independent technical unit is generated and reviewed');
 const children=(await env.admin.query('SELECT id,content_parent_run_id FROM execution.runs WHERE content_parent_run_id=$1',[root.runId])).rows;assert(children.some(c=>c.id===view.execution.runId));assert(!children.some(c=>c.id===oldRun));
 const preview=await createDeliveryWorkflow(f.options).service.preview(f.scope,f.projectId,f.versionId,'draft','md');assert.equal(preview.snapshot.outline.length,3);assert.equal(preview.snapshot.chapters.length,2);assert(preview.snapshot.draft);assert.equal(end.evidenceRequests[0].title,'资格证明');
});

test('Plan620 cumulative budget, pause and cancellation remain authoritative',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await contentFixture(env,{budget:{calls:1,input:65536,output:8192,providers:{atlas:1,runos:0}}}),v=await f.workflow().read(f.projectId,f.versionId);await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));
 const end=await tickUntil(f,s=>s.execution?.state==='needs_input');assert.equal(f.calls.length,1);assert.equal(end.execution.completed,0);
 const p=await contentFixture(env),initial=await p.workflow().read(p.projectId,p.versionId);await p.workflow().start(p.projectId,p.versionId,cmd({fingerprint:initial.fingerprint}));await p.workflow().tick('prepare-child');
 let state=await p.workflow().read(p.projectId,p.versionId),key=randomUUID();await p.workflow().control(p.projectId,p.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:state.execution.revision,operation:'pause',payload:{runId:state.execution.runId}});
 const before=p.calls.length;for(let i=0;i<4;i++)await p.workflow().tick('paused');assert.equal(p.calls.length,before);
 state=await p.workflow().read(p.projectId,p.versionId);assert.equal(state.execution.state,'paused');key=randomUUID();await p.workflow().control(p.projectId,p.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:state.execution.revision,operation:'resume',payload:{runId:state.execution.runId}});
 state=await tickUntil(p,s=>s.execution?.state==='succeeded');assert.equal(state.deliveries.length,1);
 const c=await contentFixture(env),cv=await c.workflow().read(c.projectId,c.versionId);await c.workflow().start(c.projectId,c.versionId,cmd({fingerprint:cv.fingerprint}));await c.workflow().tick('create-child');state=await c.workflow().read(c.projectId,c.versionId);key=randomUUID();await c.workflow().control(c.projectId,c.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:state.execution.revision,operation:'cancel',payload:{runId:state.execution.runId}});const sent=c.calls.length;await c.workflow().tick('cancelled');assert.equal(c.calls.length,sent);
});

test('Plan620 actual process loss resumes parent and known paid response without resending',{timeout:240000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 for(const cut of [{stopAt:'dispatch_intent',rootOnly:true},{stopAt:'call_durable'},{stopAt:'applied',rootOnly:true}])await t.test(cut.stopAt,async()=>{
  const f=await contentFixture(env),v=await f.workflow().read(f.projectId,f.versionId),run=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));
  const child=fork(new URL('./content-process.mjs',import.meta.url),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});t.after(()=>{if(child.exitCode===null)child.kill();});const message=once(child,'message');child.send({url:f.serviceUrl,binding:f.binding,oss:f.oss.origin,runId:run.runId,...cut});const [m]=await message;assert.equal(m.kind,'boundary',JSON.stringify(m));const exited=once(child,'exit');child.kill('SIGKILL');await exited;await new Promise(r=>setTimeout(r,2200));
  const final=await tickUntil(f,s=>s.execution?.state==='succeeded',140);assert.equal(final.deliveries.length,1);
  const calls=(await env.admin.query('SELECT c.id,c.status FROM execution.provider_calls c JOIN execution.runs r ON r.id=c.run_id WHERE r.content_parent_run_id=$1',[run.runId])).rows;
  assert.equal(calls.length,5);assert(calls.every(c=>c.status==='succeeded'));assert.equal(final.execution.completed,3);
 });
});

test('Plan620 content parent column preserves same-goal restart and immutable Scope FK',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env),v=await f.workflow().read(f.projectId,f.versionId),run=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));await f.workflow().tick('link-test');
 const child=(await env.admin.query('SELECT * FROM execution.runs WHERE content_parent_run_id=$1',[run.runId])).rows[0];assert(child);assert.equal(child.parent_run_id,null);
 await assert.rejects(env.admin.query('UPDATE execution.runs SET content_parent_run_id=NULL WHERE id=$1',[child.id]));
 await env.admin.query('BEGIN');try{await env.admin.query('ALTER TABLE execution.runs DISABLE TRIGGER protect_row');await env.admin.query('UPDATE execution.runs SET tenant_id=$2 WHERE id=$1',[child.id,randomUUID()]);await assert.rejects(env.admin.query('SET CONSTRAINTS ALL IMMEDIATE'));}finally{await env.admin.query('ROLLBACK');}
 const other=await contentFixture(env),ov=await other.workflow().read(other.projectId,other.versionId),otherRun=await other.workflow().start(other.projectId,other.versionId,cmd({fingerprint:ov.fingerprint}));
 await assert.rejects(f.workflow().control(f.projectId,f.versionId,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:randomUUID(),expectedRevision:'0',operation:'pause',payload:{runId:otherRun.runId}}),{code:'FORBIDDEN'});
});

test('Plan620 unknown remote outcomes are never resent and basis changes stop the parent',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env);f.options.services={...f.options.services,atlas:async(...args)=>{f.calls.push({requestId:args[0].requestId});throw Error('Synthetic connection lost after send');}};
 let v=await f.workflow().read(f.projectId,f.versionId);await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));v=await tickUntil(f,s=>s.execution?.state==='needs_input');assert.equal(f.calls.length,1);
 const q=v.execution.requests[0],key=randomUUID();await f.workflow().control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:v.execution.revision,operation:'decide',payload:{runId:v.execution.runId,requestId:q.id,fingerprint:q.fingerprint,choice:'continue'}});
 for(let i=0;i<8;i++)await f.workflow().tick('unknown-resume');assert.equal(f.calls.length,1);
 const unknown=(await env.admin.query('SELECT count(*)::int n FROM execution.provider_calls c JOIN execution.runs r ON r.id=c.run_id WHERE r.content_parent_run_id=$1 AND c.status=\'unknown\'',[v.execution.runId])).rows[0].n;assert.equal(unknown,1);
 const changed=await contentFixture(env),initial=await changed.workflow().read(changed.projectId,changed.versionId);await changed.workflow().start(changed.projectId,changed.versionId,cmd({fingerprint:initial.fingerprint}));
 const preview=await changed.service.preview(changed.scope,{kind:'version',projectId:changed.projectId,versionId:changed.versionId,value:{...changed.value.version,scopeMode:'lots',lot:'第一标包'}});await changed.service.commit(changed.scope,cmd({preview}));
 await changed.workflow().tick('stale-basis');assert.equal((await changed.workflow().read(changed.projectId,changed.versionId)).execution.state,'stale');assert.equal(changed.calls.length,0);
});

test('Changed version input resumes the original content run and cumulative budget',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await contentFixture(env),workflow=f.workflow(),initial=await workflow.read(f.projectId,f.versionId);
 const started=await workflow.start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 await tickUntil(f,()=>f.calls.length>0);
 const spent=f.calls.length;
 const original=(await workflow.read(f.projectId,f.versionId)).childExecution;
 assert(original,'the original analysis child exists before changing scope');
 const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:{...f.value.version,scopeMode:'lots',lot:'第一标包'}});
 await f.service.commit(f.scope,cmd({preview}));
 await tickUntil(f,v=>v.execution?.state==='stale');
 const stale=await workflow.read(f.projectId,f.versionId);
 assert.equal(stale.inputRefresh?.allowed,true);
 await assert.rejects(workflow.start(f.projectId,f.versionId,cmd({fingerprint:stale.fingerprint})),{code:'EXECUTION_STATE_INVALID'});
 await assert.rejects(workflow.refresh(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint},stale.execution.revision)),{code:'INPUT_STALE'});
 const refresh=cmd({fingerprint:stale.fingerprint},stale.execution.revision);
 const resumed=await workflow.refresh(f.projectId,f.versionId,refresh);
 assert.equal(resumed.runId,started.runId,'changed input must not create a fresh content budget');
 assert.deepEqual(await workflow.refresh(f.projectId,f.versionId,refresh),resumed,'lost responses replay the same accepted refresh');
 const result=await tickUntil(f,v=>v.execution?.state==='succeeded');
 assert.equal(result.execution.runId,started.runId);
 assert.equal(result.deliveries.length,1);
 assert.equal(result.budget.calls,initial.budget.calls);
 assert(f.calls.length>spent);
 assert.equal(new Set(f.calls.map(call=>call.requestId)).size,f.calls.length);
 const oldCalls=(await env.admin.query('SELECT count(*)::int n FROM execution.provider_calls WHERE run_id=$1 AND status<>\'not_sent\'',[original.runId])).rows[0].n;
 assert.equal(oldCalls,spent,'paid history of the superseded child is retained');
 assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE content_parent_run_id=$1',[started.runId])).rows[0].n,4);
});

test('Changed input recovery preserves unknown calls, explicit pauses and exhausted budgets',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const change=async f=>{const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:{...f.value.version,scopeMode:'lots',lot:'第一标包'}});await f.service.commit(f.scope,cmd({preview}));return f.workflow().read(f.projectId,f.versionId);};
 const start=async f=>{const v=await f.workflow().read(f.projectId,f.versionId);return f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));};
 await t.test('unknown provider outcome cannot be resent under changed input',async()=>{
  const f=await contentFixture(env);f.options.services={...f.options.services,atlas:async(...args)=>{f.calls.push({requestId:args[0].requestId});throw Error('Synthetic lost remote result');}};
  await start(f);await tickUntil(f,v=>v.execution?.state==='needs_input');
  const stale=await change(f),before=f.calls.length;
  assert.equal(stale.inputRefresh?.allowed,false);assert.match(stale.inputRefresh.reason,/核对结果/);
  await assert.rejects(f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:stale.fingerprint})),{code:'EXECUTION_STATE_INVALID'});
  await assert.rejects(f.workflow().refresh(f.projectId,f.versionId,cmd({fingerprint:stale.fingerprint},stale.execution.revision)),{code:'EXECUTION_STATE_INVALID'});
  for(let i=0;i<3;i++)await f.workflow().tick('no-unknown-resend');
  assert.equal(f.calls.length,before);assert.equal((await f.workflow().read(f.projectId,f.versionId)).execution.runId,stale.execution.runId);
 });
 await t.test('a changed basis never overrides an explicit pause',async()=>{
  const f=await contentFixture(env);await start(f);const v=await f.workflow().read(f.projectId,f.versionId),key=randomUUID();
  await f.workflow().control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:v.execution.revision,operation:'pause',payload:{runId:v.execution.runId}});
  const stale=await change(f);assert.equal(stale.inputRefresh?.allowed,true);assert.match(stale.inputRefresh.reason,/暂停/);
  for(let i=0;i<3;i++)await f.workflow().tick('pause-is-not-automatic-consent');assert.equal(f.calls.length,0);
  assert.equal((await f.workflow().read(f.projectId,f.versionId)).execution.desiredState,'paused');
  await f.workflow().refresh(f.projectId,f.versionId,cmd({fingerprint:stale.fingerprint},stale.execution.revision));
  assert.equal((await tickUntil(f,v=>v.execution?.state==='succeeded')).execution.runId,stale.execution.runId);
 });
 await t.test('cancellation cannot be bypassed by a changed basis',async()=>{
  const f=await contentFixture(env);await start(f);const v=await f.workflow().read(f.projectId,f.versionId),key=randomUUID();
  await f.workflow().control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:v.execution.revision,operation:'cancel',payload:{runId:v.execution.runId}});
  const stale=await change(f);assert.equal(stale.inputRefresh?.allowed,false);
  await assert.rejects(f.workflow().refresh(f.projectId,f.versionId,cmd({fingerprint:stale.fingerprint},stale.execution.revision)),{code:'EXECUTION_STATE_INVALID'});assert.equal(f.calls.length,0);
 });
 await t.test('the original cumulative call cap survives refresh',async()=>{
  const f=await contentFixture(env,{budget:{calls:1,input:1000000,output:100000,providers:{atlas:1,runos:0}}});await start(f);await tickUntil(f,v=>v.execution?.state==='needs_input');assert.equal(f.calls.length,1);
  const stale=await change(f);assert.equal(stale.inputRefresh?.allowed,true);
  const refreshed=await f.workflow().refresh(f.projectId,f.versionId,cmd({fingerprint:stale.fingerprint},stale.execution.revision));assert.deepEqual(refreshed.requests,[],'obsolete decisions cannot be offered by the new plan');
  const stopped=await tickUntil(f,v=>v.execution?.state==='needs_input');
  assert.equal(stopped.execution.runId,stale.execution.runId);assert.equal(stopped.budget.calls,1);assert.equal(f.calls.length,1);
  assert(stopped.childExecution.steps.some(step=>step.attempt?.errorCode==='EXECUTION_BUDGET_EXHAUSTED'));
 });
});

test('A completed content manuscript can be refreshed after its response scope changes',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env),workflow=f.workflow(),initial=await workflow.read(f.projectId,f.versionId);
 await workflow.start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));const completed=await tickUntil(f,v=>v.execution?.state==='succeeded');
 const originalWriting=await createWritingWorkflow({...f.options,budget:undefined}).read(f.projectId,f.versionId),originalHead=originalWriting.chapters[0].current_revision_id;
 const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:{...f.value.version,scopeMode:'lots',lot:'第一标包'}});await f.service.commit(f.scope,cmd({preview}));
 const stale=await workflow.read(f.projectId,f.versionId);assert.equal(stale.inputRefresh?.allowed,true);
 await workflow.refresh(f.projectId,f.versionId,cmd({fingerprint:stale.fingerprint},stale.execution.revision));
 const next=await tickUntil(f,v=>['succeeded','needs_input','failed'].includes(v.execution?.state));
 const writing=await createWritingWorkflow({...f.options,budget:undefined,parentRunId:completed.execution.runId}).read(f.projectId,f.versionId);
 assert.equal(next.execution.state,'succeeded',JSON.stringify({execution:next.execution,child:next.childExecution,waiting:next.waiting,writing:{workflow:writing.workflow,execution:writing.execution,handoffHash:writing.handoff.hash,preflight:writing.fullHandoff.preflight,chapters:writing.chapters.map(c=>({id:c.id,status:c.status,rev:c.current_revision_id}))},calls:f.calls.length}));
 assert.equal(next.execution.runId,completed.execution.runId);assert(next.deliveries.some(d=>d.status==='stale'));assert(next.deliveries.some(d=>d.status!=='stale'));
 assert.notEqual(writing.chapters[0].current_revision_id,originalHead);assert.equal(writing.allUnits[0].baseRevisionId,originalHead,'the current saved AI manuscript is the new CAS base');
 assert.equal(next.execution.reason,null);
});

test('Plan620 active stream renews parent grant; explicit revocation blocks adoption',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());let short=true,deadline=Date.now()+1200;const f=await contentFixture(env);f.options.getScope=()=>scope(f.binding,{allowedActions:f.scope.allowedActions,expiresAtMs:short?deadline:Date.now()+30000});
 let v=await f.workflow().read(f.projectId,f.versionId);await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));await new Promise(r=>setTimeout(r,1250));short=false;
 const final=await tickUntil(f,s=>s.execution?.state==='succeeded');assert.equal(final.deliveries.length,1);
 const revoked=await contentFixture(env);v=await revoked.workflow().read(revoked.projectId,revoked.versionId);const run=await revoked.workflow().start(revoked.projectId,revoked.versionId,cmd({fingerprint:v.fingerprint}));await revoked.workflow().tick('revoked-child');
 await env.admin.query('UPDATE execution.authorizations SET revoked_at=now(),revision=revision+1 WHERE goal_id=(SELECT goal_id FROM execution.runs WHERE id=$1)',[run.runId]);const before=revoked.calls.length;v=await tickUntil(revoked,s=>s.execution?.state==='authorization_required');assert.equal(v.execution.state,'authorization_required');assert.equal(revoked.calls.length,before);
});


test('Plan640 multiple materials unlock independent units in order and keep remaining choices visible',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env,{collaboration:'materials',writingBudget:{calls:20,input:1000000,output:100000,providers:{atlas:20,runos:0}}}),v=await f.workflow().read(f.projectId,f.versionId);
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));let result=await tickUntil(f,s=>s.execution?.state==='needs_input');assert.deepEqual(result.evidenceRequests.map(r=>r.kind).sort(),['performance','price','qualification']);assert.equal(await f.workflow().pending(),true,'A waiting parent must keep its runnable draft-delivery child scheduled');
 const writing=createWritingWorkflow({...f.options,budget:undefined}),retained=(await writing.read(f.projectId,f.versionId)).adoptions.map(a=>a.id),files=[...f.value.files];
 for(const [index,kind] of ['qualification','performance','price'].entries()){
  const quote='合成测试企业'+({qualification:'持有营业执照。',performance:'已完成类似项目并保留合同。',price:'本次投标报价为100元，已授权。'})[kind]+'仅供隔离流程验收。',file=await f.upload(quote,kind+'.md','asset');files.push(file);
  const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:f.value.version,files});await f.service.commit(f.scope,cmd({preview}));
  const before=f.calls.length;for(let i=0;i<2;i++)await f.workflow().tick('upload-is-not-proof');assert.equal(f.calls.length,before);
  const state=await writing.read(f.projectId,f.versionId),target=state.allEvidenceRequests.find(r=>r.kind===kind);assert(target);
  await writing.service.fact(f.scope,f.projectId,f.versionId,cmd({fileVersionId:file.fileVersionId,kind:kind==='price'?'commitment':'enterprise',subject:f.value.version.bidder,quote,requirements:target.requirements,validUntil:null},state.workflow.rev));
  result=await tickUntil(f,s=>index===2?s.execution?.state==='succeeded':s.execution?.state==='needs_input'&&s.evidenceRequests.length===2-index&&s.childExecution?.state==='needs_input');
  assert.equal(result.execution.runId,root.runId);const current=await writing.read(f.projectId,f.versionId);assert(retained.every(id=>current.adoptions.some(a=>a.id===id)));assert.equal(current.facts.length,index+1);assert(!result.evidenceRequests.some(r=>r.kind===kind));
 }
 assert.equal(new Set(f.calls.map(c=>c.requestId)).size,f.calls.length);assert.equal((await writing.read(f.projectId,f.versionId)).chapters.filter(c=>c.status==='adopted').length,4);
});

test('Confirmed evidence during a parent draft snapshot continues the same goal without a transport-unknown stop',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await contentFixture(env,{mixed:true}),initial=await f.workflow().read(f.projectId,f.versionId);
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 await tickUntil(f,view=>view.execution?.state==='needs_input');
 const writing=createWritingWorkflow({...f.options,budget:undefined});
 const quote='合成测试企业持有营业执照，仅供隔离续接验收。',asset=await f.upload(quote,'concurrent-proof.md','asset');
 const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:f.value.version,files:[...f.value.files,asset]});
 await f.service.commit(f.scope,cmd({preview}));
 const view=await writing.read(f.projectId,f.versionId),retained=view.adoptions.map(a=>a.id);
 const fact=cmd({fileVersionId:asset.fileVersionId,kind:'enterprise',subject:f.value.version.bidder,quote,requirements:view.allEvidenceRequests[0].requirements,validUntil:null},view.workflow.rev);
 const waiting=await f.workflow().read(f.projectId,f.versionId),request=waiting.execution.requests[0],key=randomUUID();
 await f.workflow().control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:waiting.execution.revision,operation:'decide',payload:{runId:root.runId,requestId:request.id,fingerprint:request.fingerprint,choice:'continue'}});
 let parentExecuting=false,injected=false;
 const persistence=f.options.persistence;
 f.options.boundary=async phase=>{if(phase==='dispatch_intent'||phase==='unknown')parentExecuting=true;};
 f.options.persistence={...persistence,async transaction(scope,action,work){
  const result=await persistence.transaction(scope,action,work);
  // Commit a real fact between delivery.preview's two guard snapshots, after
  // the original read transaction has released its locks.
  if(parentExecuting&&!injected&&action==='project.read'&&result?.p&&result?.v&&Array.isArray(result.chapters)&&typeof result.hash==='string'){
   injected=true;await writing.service.fact(f.scope,f.projectId,f.versionId,fact);
  }
  return result;
 }};
 await f.workflow().tick('parent-snapshot-race');parentExecuting=false;
 assert.equal(injected,true,'The actual preview/fact interleaving must be reached');
 const interrupted=await f.workflow().read(f.projectId,f.versionId);
 assert.equal(interrupted.execution.state,'waiting_retry','A changed local draft snapshot is deferred, not an unknown external call');
 const end=await tickUntil(f,value=>value.execution?.state==='succeeded');
 assert.equal(end.execution.runId,root.runId);assert.equal(end.evidenceRequests.length,0);
 const final=await writing.read(f.projectId,f.versionId);
 assert.equal(final.facts.length,1);assert(retained.every(id=>final.adoptions.some(a=>a.id===id)));
 assert.equal(new Set(f.calls.map(call=>call.requestId)).size,f.calls.length);
 assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.provider_calls WHERE run_id=$1',[root.runId])).rows[0].n,0);
 assert(end.deliveries.some(delivery=>delivery.status!=='stale'));
});

test('Plan640 multiple explicit tender choices resume the original parent without another confirm click',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env,{collaboration:'choices'}),v=await f.workflow().read(f.projectId,f.versionId),root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:v.fingerprint}));
 await tickUntil(f,s=>s.execution?.state==='needs_input');const tender=createTenderWorkflow(f.options);let view=await tender.read(f.projectId,f.versionId);assert.equal(view.issues.filter(i=>!i.decision_id).length,2);const initialCalls=f.calls.length;
 for(const [index,issue] of view.issues.entries()){
  view=await tender.read(f.projectId,f.versionId);const current=view.issues.find(i=>i.id===issue.id),effects=Object.fromEntries(current.affected_keys.map(key=>[key,'included']));
  await tender.service.decide(f.scope,f.projectId,f.versionId,cmd({issueId:issue.id,choice:0,note:'用户明确选择，合成验收。',effects},view.workflow.rev));
  if(!index){for(let i=0;i<4;i++)await f.workflow().tick('one-choice-only');assert.equal(f.calls.length,initialCalls);assert.equal((await f.workflow().read(f.projectId,f.versionId)).execution.state,'needs_input');}
 }
 view=await tender.read(f.projectId,f.versionId);let key=randomUUID();await tender.control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:view.execution.revision,operation:'pause',payload:{runId:view.execution.runId}});for(let i=0;i<3;i++)await f.workflow().tick('separately-paused-child');assert.equal(f.calls.length,initialCalls);assert.equal((await f.workflow().read(f.projectId,f.versionId)).execution.state,'needs_input');view=await tender.read(f.projectId,f.versionId);key=randomUUID();await tender.control(f.projectId,f.versionId,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:view.execution.revision,operation:'resume',payload:{runId:view.execution.runId}});
 const end=await tickUntil(f,s=>s.execution?.state==='succeeded');assert.equal(end.execution.runId,root.runId);assert.equal((await tender.read(f.projectId,f.versionId)).issues.filter(i=>i.resolution_kind==='selection').length,2);assert.equal(f.calls.filter(c=>!c.writing).length,2,'Original extraction retained; only planning is new');
});


test('Plan640 configuration commit locks its Runs before the project, matching background workers',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await contentFixture(env),view=await f.workflow().read(f.projectId,f.versionId),run=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:view.fingerprint}));
 const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:f.value.version,files:f.value.files});
 const c=env.admin.connectionParameters,probe=new pg.Client({host:c.host,port:c.port,user:c.user,password:c.password,database:c.database});await probe.connect();let saving;
 await env.admin.query('BEGIN');await env.admin.query('SELECT id FROM proposal.projects WHERE id=$1 FOR UPDATE',[f.projectId]);
 try{
  saving=f.service.commit(f.scope,cmd({preview}));let waiting=false;
  for(let i=0;i<80;i++){const rows=(await probe.query("SELECT query FROM pg_stat_activity WHERE application_name='jadera-agent-server' AND wait_event_type='Lock'")).rows;if(rows.some(r=>r.query.includes('proposal.projects'))){waiting=true;break;}await new Promise(r=>setTimeout(r,20));}
  assert(waiting,'Commit reached the held project row');await probe.query('BEGIN');await assert.rejects(probe.query('SELECT id FROM execution.runs WHERE id=$1 FOR UPDATE NOWAIT',[run.runId]),{code:'55P03'});await probe.query('ROLLBACK');
 }finally{await env.admin.query('ROLLBACK');await probe.end();if(saving)await saving;}
 assert.equal(f.calls.length,0,'Configuration synchronization does not invoke a model');
});

test('Explicit recovery replaces only a missing generation and resumes the original goal to Markdown', {timeout:120000}, async t=>{
 const env=await r31Environment();
 t.after(()=>env.close());
 const f=await contentFixture(env);
 const atlas=f.options.services.atlas;
 let dropped=false;
 f.options.services.atlas=async(input,...args)=>{
  const response=await atlas(input,...args);
  const context=JSON.parse(input.messages[1].content);
  if(!dropped&&context.evidence&&!context.content){
   dropped=true;
   throw Error('Stream ended before the result was committed');
  }
  return response;
 };
 const initial=await f.workflow().read(f.projectId,f.versionId);
 const start=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 const held=await tickUntil(f,v=>v.execution?.state==='needs_input'&&v.childExecution?.state==='unknown_outcome');
 const step=held.childExecution.steps.find(s=>s.key==='w0u0s0');
 const original=held.childExecution.calls.find(c=>c.stepId===step.stepId);
 assert.equal(original.status,'unknown');
 const before=f.calls.length;
 assert.equal(await f.workflow().pending(),false);
 assert.equal(await f.workflow().tick('no-automatic-generation'),false);
 assert.equal(f.calls.length,before);

 const writing=()=>createWritingWorkflow({...f.options,budget:f.options.writingBudget,parentRunId:start.runId});
 const retry={schemaVersion:2,requestId:randomUUID(),idempotencyKey:randomUUID(),
  expectedRevision:held.childExecution.revision,operation:'retrySelected',
  payload:{runId:held.childExecution.runId,stepIds:[step.stepId]}};
 const wrong={...retry,payload:{...retry.payload,stepIds:[held.childExecution.steps.find(s=>s.key==='w0u0s1').stepId]}};
 await assert.rejects(writing().control(f.projectId,f.versionId,wrong),{code:'EXECUTION_STATE_INVALID'});
 const accepted=await writing().control(f.projectId,f.versionId,retry);
 assert.deepEqual(await writing().control(f.projectId,f.versionId,retry),accepted);
 assert.equal(accepted.runId,held.childExecution.runId);
 assert.equal(f.calls.length,before);
 const complete=await tickUntil(f,v=>v.execution?.state==='succeeded');
 assert.equal(complete.execution.runId,start.runId);
 assert.equal(complete.deliveries.length,1);
 assert.equal(complete.stageFacts.writing.state,'available');
 const rows=(await env.admin.query('SELECT request_ref,status,file_version_id FROM execution.provider_calls WHERE step_id=$1 ORDER BY created_at',[step.stepId])).rows;
 assert.equal(rows.length,2);
 assert.equal(rows[0].request_ref,original.requestId);
 assert.equal(rows[0].status,'unknown');
 assert.equal(rows[0].file_version_id,null);
 assert.equal(rows[1].status,'succeeded');
 assert.ok(rows[1].file_version_id);
 assert.notEqual(rows[0].request_ref,rows[1].request_ref);
 assert.equal(new Set(f.calls.map(call=>call.requestId)).size,f.calls.length);
});

test('Recovery refuses a fresh dispatch when the original writing allowance is exhausted', {timeout:90000}, async t=>{
 const env=await r31Environment();
 t.after(()=>env.close());
 const f=await contentFixture(env,{writingBudget:{calls:1,input:65536,output:10240,providers:{atlas:1,runos:0}}});
 const atlas=f.options.services.atlas;
 f.options.services.atlas=async(input,...args)=>{
  const response=await atlas(input,...args);
  if(Array.isArray(JSON.parse(input.messages[1].content).evidence))throw Error('Result unavailable');
  return response;
 };
 const initial=await f.workflow().read(f.projectId,f.versionId);
 const start=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 const held=await tickUntil(f,v=>v.execution?.state==='needs_input'&&v.childExecution?.state==='unknown_outcome');
 const step=held.childExecution.steps.find(s=>s.state==='unknown_outcome');
 const writing=createWritingWorkflow({...f.options,budget:f.options.writingBudget,parentRunId:start.runId});
 const before=f.calls.length;
 await assert.rejects(writing.control(f.projectId,f.versionId,{
  schemaVersion:2,requestId:randomUUID(),idempotencyKey:randomUUID(),expectedRevision:held.childExecution.revision,
  operation:'retrySelected',payload:{runId:held.childExecution.runId,stepIds:[step.stepId]},
 }),{code:'EXECUTION_BUDGET_EXHAUSTED'});
 assert.equal(await f.workflow().pending(),false);
 assert.equal(f.calls.length,before);
 assert.equal((await writing.read(f.projectId,f.versionId)).execution.state,'unknown_outcome');
});

test('Late independent adoption publishes a partial draft, then verified project-profile evidence resumes the original manuscript', {timeout:160000}, async t=>{
 const env=await r31Environment();
 t.after(()=>env.close());
 const titleRow='| **项目名称** | 合成系统实施项目 |';
 const buyerRow='| **采购人** | 合成采购单位 |';
 const identifierRow='| **询比编号** | FIXTURE-42 |';
 const sourceText=['必须提交实施方案，列出核验记录。','','|  |  |','| --- | --- |',titleRow,buyerRow,identifierRow,'| **采购方式** | 询比采购 |'].join('\n');
 const f=await contentFixture(env,{sourceText,writingBudget:{calls:20,input:1000000,output:32000,providers:{atlas:20,runos:0}}});
 const atlas=f.options.services.atlas;
 let interrupted=false,technicalGeneration=0;
 f.options.services.atlas=async(input,...args)=>{
  const context=JSON.parse(input.messages[1].content);
  const wire=await atlas(input,...args);
  let value=JSON.parse(wire.message.content);
  if(context.units){
   const profile=context.units.find(unit=>unit.text.includes(identifierRow));
   if(profile)value.requirements.push({key:'procurement-profile',text:'分列项目名称、采购人及询比编号',category:'business',scope:'included',citations:[{unitId:profile.id,quote:'FIXTURE-42'},{unitId:profile.id,quote:'询比采购'}]});
  }else if(value.nodes){
   const node=value.nodes[0],technical=context.requirements.find(requirement=>requirement.category==='technical').id,
    business=context.requirements.find(requirement=>requirement.category==='business').id;
   value.nodes=[{...node,key:'business',title:'商务条款响应',pages:1,requirements:[business],
    responses:[{requirementId:business,kind:'declaration',detail:'分列采购人、项目名称及询比编号'}]},
   {...node,pages:context.targetPages-1,requirements:[technical],responses:node.responses.filter(response=>response.requirementId===technical)}];
  }else if(context.title==='实施方案'&&!context.content&&!context.allowedBlocks){
   technicalGeneration++;
   if(!interrupted){interrupted=true;throw Error('Original technical generation lost its response');}
  }else if(context.title==='商务条款响应'&&value.blocks){
   const verified=context.evidence.find(evidence=>evidence.text.includes(buyerRow)&&evidence.text.includes(titleRow));
   value.blocks=[{id:'b1',kind:'paragraph',claim:'source',requirements:[context.requirements[0].id],
    evidence:verified?[verified.id]:[context.evidence[0].id],
    text:verified?'项目名称：合成系统实施项目。采购人：合成采购单位。询比编号：FIXTURE-42。':
     '采购人：合成系统实施项目。询比编号：FIXTURE-42。'}];
  }
  return {...wire,message:{...wire.message,content:JSON.stringify(value)}};
 };
 const initial=await f.workflow().read(f.projectId,f.versionId);
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 const held=await tickUntil(f,v=>v.execution?.state==='needs_input'&&v.childExecution?.state==='unknown_outcome');
 const technical=held.childExecution.steps.find(step=>step.state==='unknown_outcome'&&/s0$/.test(step.key));
 assert.equal(technical.state,'unknown_outcome');
 assert.equal(held.deliveries.length,0);
 const writing=createWritingWorkflow({...f.options,budget:f.options.writingBudget,parentRunId:root.runId});
 await writing.control(f.projectId,f.versionId,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:randomUUID(),
  expectedRevision:held.childExecution.revision,operation:'retrySelected',payload:{runId:held.childExecution.runId,stepIds:[technical.stepId]}});
 const draftQueued=await tickUntil(f,v=>v.execution?.state==='needs_input'&&v.childExecution?.state==='needs_input'&&
  v.stageFacts.writing.state==='available'&&!v.deliveries.length);
 assert.equal(draftQueued.backgroundWork,null,'The ordinary read has no automatic wake hint');
 assert.equal((await f.workflow().read(f.projectId,f.versionId,true)).backgroundWork,'draft');
 const otherProject=await f.start(await f.setup());
 assert.equal((await f.workflow().read(otherProject.projectId,otherProject.versionId,true)).backgroundWork,null,
  'Reading another project does not schedule the ready draft');
 const observer=await scope(f.binding,{allowedActions:f.scope.allowedActions.filter(action=>action!=='execution.control')});
 const observed=await createContentWorkflow({...f.options,getScope:async()=>observer}).read(f.projectId,f.versionId,true);
 assert.equal(observed.execution.runId,root.runId);
 assert.equal(observed.backgroundWork,null,'Reading execution history does not grant authority to wake it');
 const partial=await tickUntil(f,v=>v.deliveries.length===1);
 assert.equal(partial.execution.runId,root.runId);
 assert.equal(partial.execution.state,'needs_input');
 const active=await writing.read(f.projectId,f.versionId);
 const retained=active.chapters.find(chapter=>chapter.logical_key==='implementation');
 assert.equal(retained.status,'adopted');
 const delivery=createDeliveryWorkflow(f.options);
 const first=await delivery.service.download(f.scope,f.projectId,f.versionId,partial.deliveries[0].id,'md');
 assert.match(first.bytes.toString('utf8'),/交付实施方案及对应核验记录/);
 assert.match(first.bytes.toString('utf8'),/缺少正文：商务条款响应/);
 const used=f.calls.length;
 assert.equal(await f.workflow().pending(),false);
 assert.equal((await f.workflow().read(f.projectId,f.versionId,true)).backgroundWork,null);
 await f.workflow().tick('completed-partial-is-not-requeued');
 assert.equal((await f.workflow().read(f.projectId,f.versionId)).deliveries.length,1);
 assert.equal(f.calls.length,used);

 const tenderCalls=f.calls.filter(call=>!call.writing).length;
 // Recreate the version boundary where the original title citation exists after a legacy writing snapshot.
 const tender=await createTenderWorkflow(f.options).read(f.projectId,f.versionId);
 const req=tender.requirements.find(requirement=>requirement.category==='business');
 const citation=tender.citations.find(citation=>citation.requirement_revision_id===req.id);
 const unit=tender.units.find(unit=>unit.id===citation.source_unit_id);
 const start=unit.text.indexOf(titleRow);
 assert(start>=0);
 await env.admin.query(`INSERT INTO proposal.citations
   (tenant_id,workspace_id,product_id,org_id,project_id,compilation_version_id,requirement_id,requirement_revision_id,source_unit_id,quote,span,quote_hash)
   SELECT tenant_id,workspace_id,product_id,org_id,project_id,compilation_version_id,requirement_id,requirement_revision_id,source_unit_id,$2,$3::jsonb,$4
   FROM proposal.citations WHERE id=$1`,[citation.id,titleRow,JSON.stringify({start,end:start+titleRow.length}),textHash(titleRow)]);
 assert.equal(await f.workflow().pending(),true);
 assert.equal((await f.workflow().read(f.projectId,f.versionId,true)).backgroundWork,'writing');
 const refreshed=await writing.read(f.projectId,f.versionId);
 assert(refreshed.units.some(unit=>unit.logicalKey==='business'&&unit.evidence.some(e=>e.sourceProfile)),JSON.stringify(refreshed.units.map(unit=>[unit.logicalKey,unit.evidence.map(e=>e.text)])));
 assert(await writing.canRefreshSourceEvidence(f.projectId,f.versionId,refreshed),'Original blocked adoption should be eligible for source refresh');
 const completed=await tickUntil(f,v=>v.execution?.state==='succeeded');
 const adopted=await writing.read(f.projectId,f.versionId);
 assert.equal(adopted.execution.runId,held.childExecution.runId);
 assert.equal(adopted.chapters.find(chapter=>chapter.logical_key==='implementation').current_revision_id,retained.current_revision_id);
 assert.equal(adopted.chapters.find(chapter=>chapter.logical_key==='business').status,'adopted');
 assert.equal(technicalGeneration,2);
 assert.equal(f.calls.filter(call=>!call.writing).length,tenderCalls);
 assert.equal(completed.deliveries.length,2);
 const output=await delivery.service.download(f.scope,f.projectId,f.versionId,completed.deliveries[0].id,'md');
 assert.match(output.bytes.toString('utf8'),/采购人：合成采购单位/);
 assert.match(output.bytes.toString('utf8'),/引.{0,2}依据/);
 assert.doesNotMatch(output.bytes.toString('utf8'),/缺少正文：商务条款响应/);
});

test('An existing manuscript renews both expired grants, corrects an exact tender quote and keeps its history', {timeout:160000}, async t=>{
 const env=await r31Environment();
 t.after(()=>env.close());
 const title='商务条款响应';
 const fees='服务商自行承担全部响应编制、递交相关费用，采购人不承担该部分任何费用';
 const sourceText=['必须提交实施方案，列出核验记录。','须提供营业执照复印件',fees].join('\n\n');
 const f=await contentFixture(env,{mixed:true,sourceText});
 const atlas=f.options.services.atlas;
 f.options.services.atlas=async(input,...args)=>{
  const context=JSON.parse(input.messages[1].content);
  const wire=await atlas(input,...args);
  const result=JSON.parse(wire.message.content);
  if(context.units){
   const clause=context.units.find(unit=>unit.text.includes(fees));
   if(clause)result.requirements.push({key:'fees',text:'说明响应费用负担',category:'business',scope:'included',citations:[{unitId:clause.id,quote:fees}]});
  }else if(result.nodes){
   const business=context.requirements.find(r=>r.category==='business');
   const [implementation,qualification]=result.nodes;
   result.nodes=[{...implementation,pages:implementation.pages-1,requirements:implementation.requirements.filter(id=>id!==business.id),
    responses:implementation.responses.filter(r=>r.requirementId!==business.id)},
   {...implementation,key:'business',title,pages:1,requirements:[business.id],responses:[{requirementId:business.id,kind:'declaration',detail:'引述原文费用条款'}]},qualification];
  }else if(context.title===title&&result.blocks){
   const quote=context.evidence.find(entry=>entry.text===fees);
   assert(quote);
   const req=context.requirements.map(r=>r.id);
   result.blocks=[{id:'heading',kind:'heading',level:2,claim:'source',requirements:[],evidence:[],text:title},
    {id:'fees',kind:'paragraph',claim:'commitment',requirements:req,evidence:[quote.id],text:'响应编制、递交相关费用：'+fees+'。'}];
  }
  return {...wire,message:{...wire.message,content:JSON.stringify(result)}};
 };
 const initial=await f.workflow().read(f.projectId,f.versionId);
 const root=await f.workflow().start(f.projectId,f.versionId,cmd({fingerprint:initial.fingerprint}));
 const child=(await tickUntil(f,view=>view.stage==='writing-review'&&!!view.childExecution)).childExecution;
 const scopeNow=await f.getScope();
 const stored=await f.persistence.transaction(scopeNow,'execution.read',async tx=>{
  const run=await first(tx,'exReadRun',[child.runId]);
  return (await first(tx,'exPlan',[run.current_plan_revision_id])).configuration;
 });
 const steps=stored.steps.map(step=>{
  if(step.kind!=='writing_repair'||step.input.unit.logicalKey!=='business')return step;
  const input={...step.input};delete input.sourceClaimRules;
  return {...step,input};
 });
 const key=randomUUID();
 await createExecutionRepository(f.persistence,writingRegistry).control(scopeNow,{
  schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:child.revision,operation:'replan',
  payload:{runId:child.runId,plan:{...stored,steps}},
 });

 const writing=createWritingWorkflow({...f.options,budget:undefined,parentRunId:root.runId});
 let before=await writing.read(f.projectId,f.versionId);
 for(let i=0;i<20&&before.execution.state!=='needs_input';i++){
  await writing.tick('legacy-claim-rules');
  before=await writing.read(f.projectId,f.versionId);
 }
 assert.equal(before.execution.state,'needs_input');
 const parked=await f.workflow().read(f.projectId,f.versionId);
 const technical=before.chapters.find(chapter=>chapter.logical_key==='implementation');
 assert.equal(technical.status,'adopted');
 assert.equal(before.chapters.find(chapter=>chapter.logical_key==='business').status,'draft');
 assert.equal(parked.childExecution.runId,child.runId);
 assert.deepEqual(parked.evidenceRequests.map(request=>request.kind),['qualification']);
 assert.equal(before.findings.filter(finding=>finding.severity==='blocking').length,2);
 assert(await writing.parkedSourceClaimRepair(f.projectId,f.versionId,before));
 assert.equal(await writing.parkedSourceClaimRepair(f.projectId,f.versionId,{...before,execution:{...before.execution,desiredState:'paused'}}),null);
 const calls=f.calls.length;
 const files=createDeliveryWorkflow(f.options);
 const preview=await files.service.preview(f.scope,f.projectId,f.versionId,'draft','md');
 const historyRun=await files.start(f.projectId,f.versionId,cmd({fingerprint:preview.fingerprint,mode:'draft',formats:['md']}));
 for(let i=0;i<8;i++){
  if((await files.read(f.projectId,f.versionId)).deliveries.some(d=>d.run_id===historyRun.runId&&d.status==='draft'))break;
  await files.tick('historical-md');
 }
 const history=(await f.workflow().read(f.projectId,f.versionId)).deliveries.find(d=>d.runId===historyRun.runId);
 assert.equal(history?.status,'draft');
 const historicalFile=await files.service.download(f.scope,f.projectId,f.versionId,history.id,'md');
 if(parked.execution.state!=='needs_input')await tickUntil(f,view=>view.execution.state==='needs_input');
 assert.equal((await writing.read(f.projectId,f.versionId)).chapters.find(chapter=>chapter.logical_key==='business').status,'draft');

 const originalGrants=await f.persistence.transaction(scopeNow,'execution.control',async tx=>{
  const result=[];
  for(const runId of [root.runId,child.runId]){
   const run=await first(tx,'exReadRun',[runId]),goal=await first(tx,'exGoal',[run.goal_id]);
   const grant=await first(tx,'exReadGrant',[goal.authorization_id]);
   const expired=await insert(tx,'authorization',run.project_id,{goal_id:goal.id,subject_kind:grant.subject_kind,subject_ref:grant.subject_ref,
    requested_by_kind:grant.requested_by_kind,requested_by_ref:grant.requested_by_ref,actions:grant.actions,resources:grant.resources,
    policy_revision:grant.policy_revision,expires_at:new Date(Date.now()-1000).toISOString()});
   await rows(tx,'exSetAuthorization',[goal.id,expired.id]);
   result.push({goalId:goal.id,id:expired.id,resources:grant.resources});
  }
  return result;
 });
 const observer=await scope(f.binding,{allowedActions:scopeNow.allowedActions.filter(action=>action!=='execution.control')});
 const observerView=await createContentWorkflow({...f.options,getScope:async()=>observer}).read(f.projectId,f.versionId,true);
 assert.equal(observerView.backgroundWork,null);
 const ownerView=await f.workflow().read(f.projectId,f.versionId,true);
 assert.equal(ownerView.backgroundWork,'writing');
 assert.equal(ownerView.execution.runId,root.runId);
 assert.equal(ownerView.childExecution.runId,child.runId);
 const partial=await tickUntil(f,view=>view.stageFacts.writing.detail.startsWith('2 / 3')&&view.deliveries.some(d=>d.status==='draft'&&d.id!==history.id));
 await f.persistence.transaction(scopeNow,'execution.read',async tx=>{
  for(const old of originalGrants){
   const goal=await first(tx,'exGoal',[old.goalId]),grant=await first(tx,'exReadGrant',[goal.authorization_id]);
   assert.notEqual(grant.id,old.id);
   assert.equal(grant.live,true);
   assert.equal(grant.subject_ref,scopeNow.actor.id);
   assert.deepEqual(grant.resources,old.resources);
  }
 });
 const after=await writing.read(f.projectId,f.versionId);
 assert.equal(partial.execution.runId,root.runId);
 assert.equal(after.execution.runId,child.runId);
 assert.equal(after.chapters.find(chapter=>chapter.logical_key==='implementation').current_revision_id,technical.current_revision_id);
 const business=after.chapters.find(chapter=>chapter.logical_key==='business');
 assert.equal(business.status,'adopted');
 assert.deepEqual(business.content.blocks.map(block=>block.claim),['proposal','source']);
 assert.equal(f.calls.length,calls);
 assert.deepEqual(partial.evidenceRequests.map(request=>request.kind),['qualification']);
 assert.equal(after.dispositions.filter(item=>item.action==='fixed').length,2);
 assert.equal(partial.deliveries.find(d=>d.id===history.id)?.status,'stale');
 const retainedFile=await files.service.download(f.scope,f.projectId,f.versionId,history.id,'md');
 assert.deepEqual(retainedFile.bytes,historicalFile.bytes);
 const draft=partial.deliveries.find(d=>d.status==='draft'&&d.id!==history.id);
 const received=await files.service.download(f.scope,f.projectId,f.versionId,draft.id,'md');
 assert.equal(createHash('sha256').update(received.bytes).digest('hex'),draft.entries[0].hash);
 assert.match(received.bytes.toString('utf8'),/服务商自行承担全部响应编制、递交相关费用/);
 assert.match(received.bytes.toString('utf8'),/缺少正文：资格证明/);
});
