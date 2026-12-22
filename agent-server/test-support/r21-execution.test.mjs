import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import pg from 'pg';
import {environment,command,specs,provider,until,registry,settings} from './r21-fixtures.mjs';
import {inspectDatabase} from '../scripts/check-database.mjs';
import {readModel,readDdlPlan,repositoryRoot} from '../scripts/data-model.mjs';
import {parsePlan,digest,data} from '../dist/execution/contracts.js';
import {processHarness} from './r21-process-harness.mjs';
import {scope,scoped} from './database-fixtures.mjs';
import {createPostgresPersistence,createPersistenceWithPool} from '../dist/persistence/postgres.js';
import {createExecutionRepository} from '../dist/execution/repository.js';
import {createExecutionWorker} from '../dist/execution/worker.js';
import {queryStatement} from '../dist/persistence/session.js';
import {createExecutionView} from '../dist/execution/projection.js';
import {createFileService} from '../dist/files/service.js';
import {createExecutionArtifactStore} from '../dist/execution/artifacts.js';
import {startOssFixture} from './oss-fixture.mjs';
import {CloudError,errorEnvelope} from '../dist/errors.js';
import {inspectArtifact,inspectInstalledGraph} from '../scripts/check-artifact.mjs';

test('Trusted stale input from execution or recovery stops the old plan without a transport-unknown result',{timeout:60000},async t=>{
 const env=await environment();t.after(()=>env.close());
 for(const recovery of [false,true])await t.test(recovery?'recovery':'execution',async()=>{
  const f=await env.fixture(),root=await f.start();let executions=0,queries=0;
  const worker=f.worker({querySupported:true,async execute(){executions++;if(recovery)return {kind:'deferred',code:'LOCAL_CHILD_RUNNING',retryAfterMs:0};throw new CloudError('INPUT_STALE');},async query(){queries++;throw new CloudError('INPUT_STALE');}});
  await worker.tick(f.scope,'stale-test');
  if(recovery)await until(()=>worker.tick(f.scope,'stale-test'),Boolean);
  const view=await f.repository.read(f.scope,root.runId);
  assert.equal(view.state,'stale');assert.equal(view.steps[0].state,'stale');
  assert.equal(executions,1);assert.equal(queries,recovery?1:0);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.checkpoints WHERE run_id=$1',[root.runId])).rows[0].n,0);
  assert.equal(await worker.tick(f.scope,'stale-test'),false);
 });
});

test('R2.1 real PostgreSQL durable execution acceptance',{timeout:180000},async t=>{
 const env=await environment();t.after(()=>env.close());
 const evidenceDir=path.join(repositoryRoot,'out/r21-evidence');fs.mkdirSync(evidenceDir,{recursive:true});
 const evidencePath=path.join(evidenceDir,'execution-results.json');
 fs.writeFileSync(evidencePath,JSON.stringify({status:'running',date:new Date().toISOString()}));
 const cases=[];
 const run=(id,title,fn)=>t.test(id+' '+title,async()=>{try{await fn();cases.push({id,title});}finally{await env.closeFixtures();}});
 await run('EX01','persistent command replay never duplicates run or dispatch',async()=>{
  const f=await env.fixture(),c=command('start',f.plan);
  const a=await f.repository.control(f.scope,c),b=await f.repository.control(f.scope,c);
  assert.deepEqual(a,b);assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE id=$1',[a.runId])).rows[0].n,1);
  assert.deepEqual(await f.repository.control(f.scope,{...c,requestId:randomUUID()}),a);
  const p=provider();assert(await f.worker(p).tick(f.scope,'worker'));assert.equal((await f.repository.read(f.scope,a.runId)).state,'succeeded');assert.equal(p.counts.execute,1);
 });
 await run('EX02','changed payload or stale revision cannot reuse a receipt',async()=>{
  const f=await env.fixture(),c=command('start',f.plan),a=await f.repository.control(f.scope,c);
  await assert.rejects(f.repository.control(f.scope,{...c,payload:{...f.plan,maxUnits:1}}),e=>e.code==='REVISION_CONFLICT');
  await assert.rejects(f.repository.control(f.scope,command('pause',{runId:a.runId},'0')),e=>e.code==='REVISION_CONFLICT');
 });
 await run('EX03','different start keys converge on one active target',async()=>{
  const f=await env.fixture();const r=await Promise.all([f.start(),f.start()]);
  assert.equal(r[0].runId,r[1].runId);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE project_id=$1',[f.plan.projectId])).rows[0].n,1);
 });
 await run('EX04','invalid graph and handler roll back without dispatch',async()=>{
  const f=await env.fixture(),s=specs([{},{}]);s[0].dependencies=['step1'];
  for(const changed of [s,[{...specs()[0],kind:'absent'}],[{...specs()[0],dependencies:['missing']}]])
   await assert.rejects(f.repository.control(f.scope,command('start',{...f.plan,steps:changed})),e=>e.code==='CONTRACT_INVALID');
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE project_id=$1',[f.plan.projectId])).rows[0].n,0);
 });
 const expired=runId=>until(async()=>(await env.admin.query('SELECT bool_and(lease_until<=clock_timestamp()) expired FROM execution.leases WHERE run_id=$1',[runId])).rows[0]?.expired,x=>x);
 const checkCount=async(runId)=>Number((await env.admin.query('SELECT count(*) n FROM execution.checkpoints WHERE run_id=$1',[runId])).rows[0].n);
 const crash=async(phase,{scenario='success',querySupported=true}={})=>{
  const f=await env.fixture(),a=await f.start(),h=await processHarness();
  try{
   const w=await h.worker(f,{barrier:phase,scenario,querySupported});await w.wait(m=>m.kind==='boundary'&&m.phase===phase);await w.kill();await expired(a.runId);
   const recover=await h.worker(f,{querySupported});await recover.done();
   const result=await f.repository.read(f.scope,a.runId);
   captureProvider(h,phase);
   return {result,ledger:h.ledger(),processes:[...h.evidence],checkpoints:await checkCount(a.runId),f,a};
  }finally{await h.close();}
 };
 const processEvidence=[];
 const providerEvidence=[];
 const captureProvider=(h,scenario)=>providerEvidence.push({scenario,providerPid:h.providerPid,ledger:h.ledger().map(entry=>({
  operation:entry.operation,attemptId:entry.attemptId,fingerprint:entry.fingerprint??null,resultHash:entry.result?digest(entry.result.value):null,
 }))});
 await run('EX05','controller actually exits; independent worker finishes the durable goal',async()=>{
  const f=await env.fixture(),h=await processHarness();
  try{
   const controller=await h.worker(f,{mode:'controller',plan:f.plan}),a=await controller.done();
   assert.equal(controller.child.exitCode,0);
   const w=await h.worker(f);await w.done();
   assert.equal((await f.repository.read(f.scope,a.runId)).state,'succeeded');
   assert.equal(h.ledger().filter(x=>x.operation==='execute').length,1);processEvidence.push(...h.evidence);captureProvider(h,'controller_exit');
  }finally{await h.close();}
 });
 await run('EX06','real prepared crash safely sends exactly once under a new fence',async()=>{
  const x=await crash('prepared');assert.equal(x.result.state,'succeeded');
  assert.equal(x.ledger.filter(x=>x.operation==='execute').length,1);assert.equal(x.checkpoints,1);processEvidence.push(...x.processes);
 });
 await run('EX07','real dispatch-intent crash without provider ID queries and never blindly resends',async()=>{
  const x=await crash('dispatch_intent');assert.equal(x.result.state,'unknown_outcome');
  assert.equal(x.ledger.filter(x=>x.operation==='execute').length,0);assert.equal(x.ledger.filter(x=>x.operation==='query').length,1);assert.equal(x.checkpoints,0);processEvidence.push(...x.processes);
 });
 await run('EX08','real partial-output crash adopts only the provider complete result',async()=>{
  const x=await crash('receiving',{scenario:'partial'});assert.equal(x.result.state,'succeeded');
  assert.equal(x.ledger.filter(x=>x.operation==='execute').length,1);assert.equal(x.ledger.filter(x=>x.operation==='query').length,1);assert.equal(x.checkpoints,1);processEvidence.push(...x.processes);
 });
 await run('EX09','lost success reply is queried using the original attempt identity',async()=>{
  const f=await env.fixture(),a=await f.start(),h=await processHarness();
  try{
   const w=await h.worker(f,{scenario:'lost'});await w.done();
   let r=await f.repository.read(f.scope,a.runId);assert.equal(r.state,'unknown_outcome');
   await f.repository.control(f.scope,command('resume',{runId:a.runId},r.revision));
   const b=await h.worker(f);await b.done();assert.equal((await f.repository.read(f.scope,a.runId)).state,'succeeded');
   const ledger=h.ledger(),sent=ledger.filter(x=>x.operation==='execute'),queries=ledger.filter(x=>x.operation==='query');
   assert.equal(sent.length,1);assert.equal(queries.length,1);assert.equal(queries[0].attemptId,sent[0].attemptId);processEvidence.push(...h.evidence);captureProvider(h,'lost_reply');
  }finally{await h.close();}
 });
 await run('EX10','unqueryable unknown result blocks and retains its reservation',async()=>{
  const x=await crash('dispatch_intent',{querySupported:false});
  assert.equal(x.result.state,'unknown_outcome');assert.equal(x.ledger.length,0);
  const budgets=(await env.admin.query("SELECT status FROM execution.budget_reservations b JOIN execution.attempts a ON a.id=b.attempt_id WHERE a.run_id=$1",[x.a.runId])).rows;
  assert.equal(budgets[0].status,'unknown');
  assert.equal(await x.f.worker(provider()).tick(x.f.scope,'no_blind_retry'),false);processEvidence.push(...x.processes);
 });
 await run('EX11','real result-durable crash restores verification without generation',async()=>{
  const x=await crash('result_durable');assert.equal(x.result.state,'succeeded');
  assert.equal(x.ledger.filter(x=>x.operation==='execute').length,1);assert.equal(x.ledger.filter(x=>x.operation==='query').length,0);assert.equal(x.checkpoints,1);processEvidence.push(...x.processes);
 });
 await run('EX12','verifier-only repair preserves result and has a finite repair limit',async()=>{
  const f=await env.fixture(),a=await f.start(),p=provider();
  const {createExecutionWorker}=await import('../dist/execution/worker.js');
  const bad={synthetic:{...registry.synthetic,verify:()=>false}};
  for(let i=0;i<3;i++){
   if(i){const r=await f.repository.read(f.scope,a.runId);await f.repository.control(f.scope,command('retrySelected',{runId:a.runId,stepIds:[r.steps[0].stepId]},r.revision));}
   await createExecutionWorker(f.persistence,p,bad,settings).tick(f.scope,'bad_verifier');
  }
  const r=await f.repository.read(f.scope,a.runId);
  await assert.rejects(f.repository.control(f.scope,command('retrySelected',{runId:a.runId,stepIds:[r.steps[0].stepId]},r.revision)),e=>e.code==='EXECUTION_STATE_INVALID');
  assert.equal(p.counts.execute,1);assert.equal(await checkCount(a.runId),0);
  const repair=await env.fixture(),b=await repair.start(),p2=provider();
  await createExecutionWorker(repair.persistence,p2,bad,settings).tick(repair.scope,'fail_once');
  const rr=await repair.repository.read(repair.scope,b.runId);
  await repair.repository.control(repair.scope,command('retrySelected',{runId:b.runId,stepIds:[rr.steps[0].stepId]},rr.revision));
  await repair.worker(p2).tick(repair.scope,'fixed_verifier');
  assert.equal((await repair.repository.read(repair.scope,b.runId)).state,'succeeded');assert.equal(p2.counts.execute,1);
 });
 await run('EX13','real verified crash applies one checkpoint with a fresh fence',async()=>{
  const x=await crash('verified');assert.equal(x.result.state,'succeeded');assert.equal(x.checkpoints,1);
  assert.equal(x.ledger.filter(x=>x.operation==='execute').length,1);assert.equal(x.ledger.filter(x=>x.operation==='query').length,0);processEvidence.push(...x.processes);
 });
 await run('EX14','applied crash and notification-sent crash redeliver without applying twice',async()=>{
  const x=await crash('applied');assert.equal(x.result.state,'succeeded');assert.equal(x.checkpoints,1);assert.equal(x.ledger.filter(x=>x.operation==='execute').length,1);
  const h=await processHarness();
  try{
   const pub=await h.worker(x.f,{mode:'publisher',barrier:'notification_sent'});await pub.wait(m=>m.kind==='boundary');await pub.kill();
   const before=(await env.admin.query("SELECT event_id FROM execution.outbox_entries WHERE run_id=$1 AND status='sending'",[x.a.runId])).rows[0];
   await until(async()=>(await env.admin.query("SELECT claim_until<=clock_timestamp() expired FROM execution.outbox_entries WHERE run_id=$1 AND status='sending'",[x.a.runId])).rows[0]?.expired,Boolean);
   const messages=[];assert(await x.f.repository.publishOne(x.f.scope,'replacement',1000,async v=>messages.push(v)));
   assert.equal(messages[0].sourceSequence,'1');
   assert.equal((await env.admin.query("SELECT status FROM execution.outbox_entries WHERE event_id=$1",[before.event_id])).rows[0].status,'sent');
   assert.equal(await checkCount(x.a.runId),1);processEvidence.push(...x.processes,...h.evidence);
  }finally{await h.close();}
  const same=await env.fixture(),a=await same.start();let reached,release;
  const atSend=new Promise(r=>reached=r),hold=new Promise(r=>release=r);
  const old=same.repository.publishOne(same.scope,'same_owner',100,async()=>{reached();await hold;}).catch(e=>e);
  await atSend;await until(async()=>(await env.admin.query("SELECT claim_until<=clock_timestamp() expired FROM execution.outbox_entries WHERE run_id=$1",[a.runId])).rows[0].expired,Boolean);
  assert(await same.repository.publishOne(same.scope,'same_owner',1000,async()=>{}));release();
  assert.equal((await old).code,'EXECUTION_LEASE_LOST');
 });
 await run('EX15','two real workers fence a paused event loop and reject the late owner',async()=>{
  const f=await env.fixture(),a=await f.start(),h=await processHarness();
  try{
   const old=await h.worker(f,{busyPhase:'result_durable',busyMs:2400,owner:'old'});
   await old.wait(m=>m.kind==='boundary'&&m.phase==='result_durable');await expired(a.runId);
   const newer=await h.worker(f,{owner:'new'});await newer.done();await old.done();
   assert.equal((await f.repository.read(f.scope,a.runId)).state,'succeeded');
   assert.equal(h.ledger().filter(x=>x.operation==='execute').length,1);assert.equal(await checkCount(a.runId),1);
   const cp=(await env.admin.query('SELECT fence::text FROM execution.checkpoints WHERE run_id=$1',[a.runId])).rows[0];assert.equal(cp.fence,'2');processEvidence.push(...h.evidence);captureProvider(h,'late_fence');
  }finally{await h.close();}
 });
 const read=(f,a)=>f.repository.read(f.scope,a.runId);
 const control=async(f,a,operation,payload={})=>f.repository.control(f.scope,command(operation,{runId:a.runId,...payload},(await read(f,a)).revision));
 await run('EX16','pause before send and after durable result settles safely; resume executes only remaining work',async()=>{
  for(const phase of ['prepared','result_durable']){
   const f=await env.fixture(),a=await f.start(),p=provider();let paused=false;
   await f.worker(p,{}, {async boundary(at){
    if(at===phase&&!paused){paused=true;await control(f,a,'pause');}
   }}).tick(f.scope,'pause_worker');
   const stopped=await read(f,a);assert.equal(stopped.state,'paused');assert.equal(stopped.desiredState,'paused');
   assert.equal(await f.worker(p).tick(f.scope,'paused_noop'),false);
   const calls=p.counts.execute;
   await control(f,a,'resume');await f.worker(p).tick(f.scope,'resumed');
   assert.equal((await read(f,a)).state,'succeeded');
   assert.equal(p.counts.execute,phase==='prepared'?calls+1:calls);assert.equal(await checkCount(a.runId),1);
  }
 });
 await run('EX17','cancel has its real actor; remote unknown stays queryable rather than claiming cancellation',async()=>{
  const f=await env.fixture(),a=await f.start(),p=provider();let cancelled=false;
  await f.worker(p,{}, {async boundary(at){if(at==='result_durable'&&!cancelled){cancelled=true;await control(f,a,'cancel');}}}).tick(f.scope,'cancelled');
  const r=await read(f,a);assert.equal(r.state,'cancelled');assert.equal(r.reason,'user_cancel');assert.equal(await checkCount(a.runId),0);
  const row=(await env.admin.query('SELECT control_actor_ref FROM execution.runs WHERE id=$1',[a.runId])).rows[0];assert.equal(row.control_actor_ref,f.scope.actor.id);
  const unknown=await env.fixture(),b=await unknown.start();
  const noQuery={...provider(),querySupported:false,async execute(){return {kind:'unknown',code:'TRANSPORT_UNKNOWN'};}};
  await unknown.worker(noQuery).tick(unknown.scope,'unknown');
  await control(unknown,b,'cancel');await unknown.worker(noQuery).tick(unknown.scope,'reconcile_cancel');
  const rr=await read(unknown,b);assert.equal(rr.state,'unknown_outcome');assert.equal(rr.desiredState,'cancelled');assert.equal(rr.reason,'user_cancel');
  await assert.rejects(control(unknown,b,'restart'),e=>e.code==='EXECUTION_STATE_INVALID');
  assert.equal(await checkCount(b.runId),0);
 });
 await run('EX18','restart creates lineage and reuses only checkpointed content with provenance',async()=>{
  const f=await env.fixture({steps:specs([{},{}])}),a=await f.start(),p=provider();
  await f.worker(p).tick(f.scope,'first');await control(f,a,'cancel');
  const b=await control(f,a,'restart');
  assert.notEqual(b.runId,a.runId);assert.equal(b.parentRunId,a.runId);assert.equal(b.completed,1);
  await f.worker(p).tick(f.scope,'second');assert.equal((await read(f,b)).state,'succeeded');assert.equal(p.counts.execute,2);
  assert.equal((await read(f,a)).state,'cancelled');
  const reused=(await env.admin.query("SELECT a.sha256 original,b.sha256 reused,b.reused_from_artifact_id FROM execution.artifacts b JOIN execution.artifacts a ON a.id=b.reused_from_artifact_id WHERE b.run_id=$1",[b.runId])).rows;
  assert.equal(reused.length,1);assert.equal(reused[0].original,reused[0].reused);assert.equal(await checkCount(b.runId),2);
 });
 await run('EX19','selected failed step retry never repeats successful independent branches',async()=>{
  const ss=specs([{},{}]);ss[1].dependencies=[];
  const f=await env.fixture({steps:ss}),a=await f.start(),base=provider(),perKey={};let fail=true;
  const p={...base,async execute(req,progress){perKey[req.spec.key]=(perKey[req.spec.key]??0)+1;
   if(req.spec.key==='step0'&&fail){fail=false;return {kind:'known_failed',code:'DETERMINISTIC_FAILURE'};}
   return base.execute(req,progress);
  }};
  await f.worker(p).tick(f.scope,'fail_branch');assert.equal((await read(f,a)).state,'queued');
  await f.worker(p).tick(f.scope,'independent');let r=await read(f,a);assert.equal(r.state,'failed');assert.equal(r.completed,1);
  const selected=r.steps.find(s=>s.state==='failed').stepId;
  await control(f,a,'retrySelected',{stepIds:[selected]});await f.worker(p).tick(f.scope,'selected');
  assert.equal((await read(f,a)).state,'succeeded');assert.deepEqual(perKey,{step0:2,step1:1});
 });
 await run('EX20','expiry revocation and actor takeover stop work; only renewed authority can continue',async()=>{
  const f=await env.fixture({grant:{expiresAtMs:Date.now()+800}}),a=await f.start(),p=provider();
  await until(async()=>(await env.admin.query('SELECT expires_at<=clock_timestamp() expired FROM execution.authorizations WHERE goal_id=(SELECT goal_id FROM execution.runs WHERE id=$1)',[a.runId])).rows[0].expired,Boolean);
  await assert.rejects(f.worker(p).tick(f.scope,'expired_proof'),e=>e.code==='AUTH_EXPIRED');
  f.scope=await scope(f.binding,{allowedActions:['execution.read','execution.control','execution.work'],expiresAtMs:Date.now()+60000});
  assert.equal(await f.worker(p).tick(f.scope,'expired'),false);assert.equal((await read(f,a)).state,'authorization_required');assert.equal(p.counts.execute,0);
  const other=await scope(f.binding,{allowedActions:['execution.control'],actor:{kind:'user',id:'other'},expiresAtMs:Date.now()+60000});
  await assert.rejects(f.repository.control(other,command('resume',{runId:a.runId},(await read(f,a)).revision)),e=>e.code==='FORBIDDEN');
  await control(f,a,'resume');await f.worker(p).tick(f.scope,'renewed');assert.equal((await read(f,a)).state,'succeeded');
  const revoke=await env.fixture(),b=await revoke.start(),rp=provider();
  await env.admin.query('UPDATE execution.authorizations SET revoked_at=clock_timestamp(),revision=revision+1 WHERE goal_id=(SELECT goal_id FROM execution.runs WHERE id=$1)',[b.runId]);
  await revoke.worker(rp).tick(revoke.scope,'revoked');
  await assert.rejects(control(revoke,b,'resume'),e=>e.code==='FORBIDDEN');assert.equal(rp.counts.execute,0);
  const renewed=await scope(revoke.binding,{allowedActions:['execution.control','execution.read','execution.work'],authzRevision:2,expiresAtMs:Date.now()+60000});
  await revoke.repository.control(renewed,command('resume',{runId:b.runId},(await read(revoke,b)).revision));
  await revoke.worker(rp).tick(renewed,'reauthorized');assert.equal((await read(revoke,b)).state,'succeeded');
  const readOnly=await scope(f.binding,{allowedActions:['execution.read'],expiresAtMs:Date.now()+60000});
  await assert.rejects(f.worker(p).tick(readOnly,'not_a_worker'),e=>e.code==='FORBIDDEN');
 });
 await run('EX21','replan invalidates only changed descendants; old in-flight result cannot be adopted',async()=>{
  const ss=specs([{v:1},{v:1},{v:1}]);ss[2].dependencies=[];
  const f=await env.fixture({steps:ss}),a=await f.start(),p=provider();
  for(let i=0;i<3;i++)await f.worker(p).tick(f.scope,'initial');
  const old=await read(f,a),changed=structuredClone(f.plan);changed.steps[0].input={v:2};
  const next=await control(f,a,'replan',{plan:changed});assert.equal(next.completed,1);assert.equal(next.total,3);
  for(let i=0;i<2;i++)await f.worker(p).tick(f.scope,'new_plan');
  assert.equal((await read(f,a)).state,'succeeded');assert.equal(p.counts.execute,5);assert.notEqual(next.planRevisionId,old.planRevisionId);
  const inFlight=await env.fixture(),b=await inFlight.start(),ip=provider();let changedOnce=false;
  await inFlight.worker(ip,{}, {async boundary(at){if(at==='result_durable'&&!changedOnce){changedOnce=true;
   const plan=structuredClone(inFlight.plan);plan.steps[0].input={v:'new'};
   await control(inFlight,b,'replan',{plan});
  }}}).tick(inFlight.scope,'old_plan');
  assert.equal(await checkCount(b.runId),0);
  await inFlight.worker(ip).tick(inFlight.scope,'current_plan');assert.equal((await read(inFlight,b)).state,'succeeded');assert.equal(await checkCount(b.runId),1);
 });
 await run('EX22','typed human choices bind exact step/input; duplicate and late decisions do not replay work',async()=>{
  const f=await env.fixture(),a=await f.start(),base=provider();
  const p={...base,async execute(req,progress){return req.decision==='accept'?base.execute(req,progress):{kind:'needs_input',choices:['accept','stop']};}};
  await f.worker(p).tick(f.scope,'ask');let r=await read(f,a);assert.equal(r.state,'needs_input');
  const h=(await env.admin.query('SELECT * FROM execution.human_requests WHERE run_id=$1',[a.runId])).rows[0];
  const payload={runId:a.runId,requestId:h.id,fingerprint:h.input_fingerprint,choice:'accept'},c=command('decide',payload,r.revision);
  await assert.rejects(f.repository.control(f.scope,{...c,payload:{...payload,choice:'invented'}}),e=>e.code==='REVISION_CONFLICT');
  const result=await f.repository.control(f.scope,c);assert.deepEqual(await f.repository.control(f.scope,c),result);
  await assert.rejects(control(f,a,'decide',{requestId:h.id,fingerprint:h.input_fingerprint,choice:'accept'}),e=>e.code==='REVISION_CONFLICT');
  await f.worker(p).tick(f.scope,'decided');assert.equal((await read(f,a)).state,'succeeded');
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.decision_events WHERE run_id=$1',[a.runId])).rows[0].n,1);
 });
 await run('EX23','virtual 360-second active stream completes without a 90/240-second total cutoff',async()=>{
  const f=await env.fixture(),a=await f.start();let time=0;
  const p={querySupported:false,async query(){return {kind:'unknown',code:'NO_QUERY'};},
   async execute(req,progress){for(let i=1;i<=4;i++){time+=90000;await progress({textChars:i,reasoningChars:i*10,hasData:true});}
    return {kind:'success',value:{verified:true},receipt:'long-stream'};}};
  await f.worker(p,{idleMs:120000,firstDataMs:120000},{now:()=>time}).tick(f.scope,'long_stream');
  const r=await read(f,a);assert.equal(time,360000);assert.equal(r.state,'succeeded');assert.equal(r.steps[0].attempt.textChars,'4');assert(r.steps[0].attempt.lastDataAt);
 });
 await run('EX24','empty frames do not refresh data clock; idle provider ignoring abort is bounded and unknown',async()=>{
  const f=await env.fixture(),a=await f.start();let time=0,resolve;
  const p={querySupported:false,async query(){return {kind:'unknown',code:'NO_QUERY'};},
   async execute(req,progress){
    await progress({textChars:0,reasoningChars:0,hasData:false});time=1000;
    return new Promise(r=>{resolve=r;});
   }};
  await f.worker(p,{heartbeatMs:20,firstDataMs:50,idleMs:50},{now:()=>time}).tick(f.scope,'idle');
  const r=await read(f,a);assert.equal(r.state,'unknown_outcome');assert.equal(r.steps[0].attempt.errorCode,'DATA_IDLE');assert.equal(r.steps[0].attempt.lastDataAt,null);assert.equal(r.steps[0].attempt.lastCommitAt,null);
  resolve({kind:'success',value:{verified:true},receipt:'too-late'});await new Promise(r=>setImmediate(r));assert.equal(await checkCount(a.runId),0);
  const stopped=await env.fixture(),b=await stopped.start(),abort=new AbortController();let started;
  const entered=new Promise(r=>started=r),stuck={...provider(),async execute(){started();return new Promise(()=>{});}};
  const tick=stopped.worker(stuck).tick(stopped.scope,'shutdown',abort.signal);await entered;abort.abort();await tick;
  const last=await read(stopped,b);assert.equal(last.state,'unknown_outcome');assert.equal(last.reason,null);
  assert.equal(last.steps[0].attempt.errorCode,'EXECUTOR_STOPPED');assert.equal(await checkCount(b.runId),0);
 });
 await run('EX25','Retry-After bounded attempts and renewed-authority budgets prevent infinite automatic repair',async()=>{
  const f=await env.fixture(),a=await f.start();let calls=0;
  const p={...provider(),async execute(){calls++;return {kind:'not_sent',code:'RATE_LIMITED',retryAfterMs:70};}};
  for(let i=0;i<3;i++){
   const before=Date.now();await f.worker(p).tick(f.scope,'rate_limited');
   const r=await read(f,a);
   if(i<2){assert.equal(r.state,'waiting_retry');assert(Date.parse(r.steps[0].nextRunAt)>=before+70);assert.equal(await f.worker(p).tick(f.scope,'no_busy_loop'),false);await until(async()=>Date.now()>=Date.parse(r.steps[0].nextRunAt),Boolean);}
   else assert.equal(r.state,'failed');
  }
  assert.equal(calls,3);
  const budget=await env.fixture({steps:specs([{},{}]),maxUnits:1,grant:{expiresAtMs:Date.now()+1000}}),b=await budget.start(),bp=provider();
  await budget.worker(bp).tick(budget.scope,'one_unit');
  await until(async()=>(await env.admin.query('SELECT expires_at<=clock_timestamp() expired FROM execution.authorizations WHERE goal_id=(SELECT goal_id FROM execution.runs WHERE id=$1)',[b.runId])).rows[0].expired,Boolean);
  budget.scope=await scope(budget.binding,{allowedActions:['execution.read','execution.control','execution.work'],expiresAtMs:Date.now()+60000});
  await budget.worker(bp).tick(budget.scope,'expiry');await control(budget,b,'resume');await budget.worker(bp).tick(budget.scope,'no_reset');
  assert.equal((await read(budget,b)).state,'failed');assert.equal(bp.counts.execute,1);
 });
 await run('EX26','events and shared reducer reject duplicates/out-of-order/gaps and preserve last-known values',async()=>{
  const f=await env.fixture(),a=await f.start(),p=provider();await f.worker(p).tick(f.scope,'projected');
  const r=await read(f,a),view=createExecutionView(a.runId);assert.equal(view.accept(a,'snapshot'),'accepted');
  const events=await f.repository.events(f.scope,a.runId,{runId:a.runId,sequence:'0'});
  for(let i=0;i<events.length;i++)assert.equal(events[i].sequence,String(i+1));
  const gap=events.at(-1).safe_payload;assert.equal(view.accept(gap,'event'),'snapshot_required');assert.equal(view.read().snapshot.sourceSequence,'1');assert.equal(view.read().stale,true);
  assert.equal(view.accept(r,'snapshot'),'accepted');view.unavailable();assert.equal(view.read().snapshot.completed,1);assert.equal(view.read().stale,true);
  assert.equal(view.accept(a,'snapshot'),'ignored');assert.equal(view.read().snapshot.sourceSequence,r.sourceSequence);
  assert.equal(view.accept(r,'event'),'ignored');
  const persisted=(await env.admin.query('SELECT safe_snapshot FROM execution.projections WHERE run_id=$1',[a.runId])).rows[0].safe_snapshot;
  assert.equal(persisted.sourceSequence,r.sourceSequence);assert.equal(persisted.completed,1);
  await assert.rejects(f.repository.events(f.scope,a.runId,{runId:randomUUID(),sequence:'0'}),e=>e.code==='CONTRACT_INVALID');
 });
 await run('EX27','tenant/workspace/product read control dispatch event and max-one pool boundaries are enforced',async()=>{
  const f=await env.fixture(),a=await f.start(),p=createPostgresPersistence({connectionString:env.serviceUrl,max:1}),repo=createExecutionRepository(p,registry);
  try{
   for(const changed of [{tenantId:randomUUID()},{workspaceId:randomUUID()},{productId:randomUUID()}]){
    const s=await scope({...f.binding,...changed},{allowedActions:['execution.read','execution.control','execution.work']});
    await assert.rejects(repo.read(s,a.runId),e=>e.code==='EXECUTION_NOT_FOUND');
    await assert.rejects(repo.events(s,a.runId,{runId:a.runId,sequence:'0'}),e=>e.code==='EXECUTION_NOT_FOUND');
    await assert.rejects(repo.control(s,command('pause',{runId:a.runId},a.revision)),e=>e.code==='EXECUTION_NOT_FOUND');
    assert.equal(await createExecutionWorker(p,provider(),registry,settings).tick(s,'cross_scope'),false);
    assert.equal(await repo.publishOne(s,'cross_scope',1000,async()=>assert.fail('cross-scope event')),false);
   }
   assert.equal((await repo.read(f.scope,a.runId)).runId,a.runId);
   const denied=await scope(f.binding,{allowedActions:['project.write']});
   await assert.rejects(p.transaction(denied,'project.write',tx=>queryStatement(tx,'exLockRun',[a.runId])),e=>e.code==='FORBIDDEN');
   await assert.rejects(p.transaction(f.scope,'execution.read',tx=>queryStatement(tx,'exUpdateRun',[])),e=>e.code==='FORBIDDEN');
   await assert.rejects(p.transaction(f.scope,'execution.control',tx=>queryStatement(tx,'SELECT secret',[])),e=>e.code==='CONTRACT_INVALID');
   const controls=await scope(f.binding,{allowedActions:['execution.control']});
   const paused=await repo.control(controls,command('pause',{runId:a.runId},a.revision));assert.equal(paused.state,'paused');
  }finally{await p.close();}
  const one=await env.fixture(),two=await env.fixture({binding:one.binding}),oneRun=await one.start(),twoRun=await two.start();
  let started,release;const reached=new Promise(r=>started=r),hold=new Promise(r=>release=r),base=provider();
  const slow={...base,async execute(req,progress){started();await hold;return base.execute(req,progress);}};
  const inFlight=one.worker(slow,{maxConcurrentPerScope:1}).tick(one.scope,'scope_cap_one');
  await reached;
  try{assert.equal(await two.worker(provider(),{maxConcurrentPerScope:1}).tick(two.scope,'scope_cap_two'),false);}
  finally{release();await inFlight;}
  await two.worker(provider(),{maxConcurrentPerScope:1}).tick(two.scope,'scope_cap_after');
  assert.equal((await read(one,oneRun)).state,'succeeded');assert.equal((await read(two,twoRun)).state,'succeeded');
 });
 await run('EX28','commit reply loss replays committed receipt; precommit failure rolls back all execution rows',async()=>{
  const f=await env.fixture(),pool=new pg.Pool({connectionString:env.serviceUrl,max:1});let lose=true;const releases=[];
  const transport={async connect(){
   const c=await pool.connect();return {on:(...a)=>c.on(...a),removeListener:(...a)=>c.removeListener(...a),
    async query(sql,...args){const r=await c.query(sql,...args);if(sql==='COMMIT'&&lose){lose=false;throw Error('synthetic lost commit reply');}return r;},
    release(b){releases.push(b);c.release(b);}};
  },end:()=>pool.end()};
  const persistence=createPersistenceWithPool(transport,1000),repo=createExecutionRepository(persistence,registry),c=command('start',f.plan);
  try{
   await assert.rejects(repo.control(f.scope,c),e=>e.code==='PERSISTENCE_FAILED');assert.equal(releases[0],true);
   const committed=await repo.control(f.scope,c);assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE project_id=$1',[f.plan.projectId])).rows[0].n,1);assert.equal(committed.state,'queued');
   const before=(await env.admin.query('SELECT count(*)::int n FROM execution.execution_events WHERE run_id=$1',[committed.runId])).rows[0].n;
   await assert.rejects(persistence.transaction(f.scope,'execution.control',async tx=>{await queryStatement(tx,'exUpdateStep',[committed.steps[0].stepId,'failed',null,null]);throw Error('rollback');}),e=>e.code==='PERSISTENCE_FAILED');
   assert.equal((await repo.read(f.scope,committed.runId)).steps[0].state,'queued');
   assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.execution_events WHERE run_id=$1',[committed.runId])).rows[0].n,before);
   await env.admin.query('BEGIN');
   try{
    await env.admin.query('SELECT id FROM proposal.projects WHERE id=$1 FOR UPDATE',[f.plan.projectId]);
    await assert.rejects(repo.control(f.scope,command('pause',{runId:committed.runId},committed.revision)),e=>e.code==='PERSISTENCE_FAILED');
   }finally{await env.admin.query('ROLLBACK');}
   assert.equal((await repo.read(f.scope,committed.runId)).state,'queued');
  }finally{await persistence.close();}
  const apply=await env.fixture(),a=await apply.start(),p=provider();
  await env.admin.query("CREATE FUNCTION public.r21_fail_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic commit fault' USING ERRCODE='40001'; END $$");
  await env.admin.query("CREATE CONSTRAINT TRIGGER r21_fail_commit AFTER INSERT ON execution.checkpoints DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.r21_fail_commit()");
  // A rolled-back serialization failure is recoverable persistence work. It
  // must preserve the verified attempt for takeover, without another dispatch.
  try{assert.equal(await apply.worker(p).tick(apply.scope,'commit_fault'),true);}
  finally{await env.admin.query('DROP TRIGGER r21_fail_commit ON execution.checkpoints');await env.admin.query('DROP FUNCTION public.r21_fail_commit()');}
  assert.equal(await checkCount(a.runId),0);assert.equal((await read(apply,a)).steps[0].attempt.phase,'verified');
  await expired(a.runId);await apply.worker(p).tick(apply.scope,'commit_recovery');
  assert.equal(await checkCount(a.runId),1);assert.equal(p.counts.execute,1);
 });
 await run('EX29','full catalog replay and new fence/active-slot guard mutations are detected',async()=>{
  const before=await inspectDatabase(env.admin,readModel());await env.admin.query(readDdlPlan().at(-1).sql);
  const after=await inspectDatabase(env.admin,readModel());assert.deepEqual(after.semantics,before.semantics);
  for(const mutation of [
   'DROP INDEX execution.uidx_runs_active_target',
   'ALTER TABLE execution.attempts DISABLE TRIGGER protect_attempt',
   'ALTER TABLE execution.provider_calls DISABLE TRIGGER protect_provider_call',
   'ALTER TABLE proposal.setup_drafts DISABLE TRIGGER protect_setup',
   'ALTER TABLE proposal.setup_command_receipts DISABLE TRIGGER protect_setup',
   'ALTER TABLE proposal.source_relations DISABLE TRIGGER protect_source_relation',
   'ALTER TABLE document.document_operations DISABLE TRIGGER protect_document_operation',
   'ALTER TABLE document.office_sessions DISABLE TRIGGER protect_document_operation',
   'ALTER TABLE execution.steps ALTER COLUMN handler_version DROP NOT NULL',
  ]){
   await env.admin.query('BEGIN');try{await env.admin.query(mutation);await assert.rejects(inspectDatabase(env.admin,readModel()),{code:'ERR_ASSERTION'},mutation);}finally{await env.admin.query('ROLLBACK');}
  }
 });
 const largeEvidence={};
 await run('EX30','large artifact uses immutable FileService; safe projection/evidence have no provider body or thought content',async()=>{
  const f=await env.fixture({grant:{allowedActions:['execution.read','execution.control','execution.work','file.read','file.write']}}),a=await f.start(),oss=await startOssFixture();
  try{
   const store=createExecutionArtifactStore(createFileService(f.persistence,oss.store)),value={verified:true,body:'合成正文'.repeat(18000)},hash=digest(value);
   const p={...provider(),async execute(){return {kind:'success',value,receipt:'large-result'};}};
   await createExecutionWorker(f.persistence,p,registry,settings,{},store).tick(f.scope,'large_artifact');
   const r=await read(f,a);assert.equal(r.state,'succeeded');
   const artifact=(await env.admin.query('SELECT * FROM execution.artifacts WHERE run_id=$1',[a.runId])).rows[0];
   assert.equal(artifact.inline_result,null);assert(artifact.file_version_id);assert.equal(artifact.sha256,hash);
   assert.deepEqual(await store.load(f.scope,artifact.file_version_id,hash),data(value,4194304));
   const serialized=JSON.stringify(await f.repository.events(f.scope,a.runId,{runId:a.runId,sequence:'0'}));
   assert(!serialized.includes('合成正文'));assert(!serialized.includes('inline_result'));assert(!serialized.includes('private_locator'));
   const safe=JSON.stringify(errorEnvelope(Error('secret-token-and-provider-body'),'acceptance'));assert(!safe.includes('secret-token'));
   const artifactGuard=inspectArtifact(),dependencies=inspectInstalledGraph();
   assert.equal(artifactGuard.runtimeDependencies,5);assert(dependencies.lockSha256);
   Object.assign(largeEvidence,{sha256:hash,bytes:new TextEncoder().encode(JSON.stringify(value)).length,privatePut:oss.requests.filter(x=>x.method==='PUT').every(x=>x.v4&&x.acl==='private'&&x.forbidOverwrite==='true')});
  }finally{await oss.close();}
 });
 let catalog;await t.test('final catalog',async()=>{catalog=await inspectDatabase(env.admin,readModel());});
 const stats=(await env.admin.query('SELECT count(*)::int attempts,count(*) FILTER(WHERE dispatch_state=\'applied\')::int applied FROM execution.attempts')).rows[0];
 fs.writeFileSync(evidencePath,JSON.stringify({schema:'jadera-r21-execution-acceptance/1',date:new Date().toISOString(),status:cases.length===30?'passed':'failed',node:process.version,postgres:env.cluster.binaryVersion??'owned external PG16',catalog:{tables:catalog.tables,columns:catalog.columns,foreignKeys:catalog.foreignKeys,checks:catalog.checks},cases,processEvidence,providerEvidence,largeEvidence,stats,paidCalls:0,productionOperations:0},null,2));
 assert.equal(cases.length,30);
});
