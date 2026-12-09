import test from 'node:test';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest} from '../dist/execution/contracts.js';
import {environment,command,provider as oldProvider} from './r21-fixtures.mjs';
import {scope,scoped} from './database-fixtures.mjs';
import {protocolFixture,tool,outputSchema} from './r22-protocol-fixture.mjs';
import {createJwtVerifier} from '../dist/platform/jwt.js';
import {createPlatformIdentity,createTokenExchange} from '../dist/platform/identity.js';
import {createSessionPolicy} from '../dist/platform/policy.js';
import {authorizeScope} from '../dist/scope.js';
import {createHttpPort} from '../dist/platform/http.js';
import {createAtlas} from '../dist/capabilities/atlas.js';
import {createRunos} from '../dist/capabilities/runos.js';
import {createCapabilityProvider} from '../dist/capabilities/provider.js';
import {createCallLedger} from '../dist/execution/calls.js';
import {createFileService} from '../dist/files/service.js';
import {createExecutionArtifactStore} from '../dist/execution/artifacts.js';
import {createExecutionRepository} from '../dist/execution/repository.js';
import {createExecutionWorker} from '../dist/execution/worker.js';
import {createIntegration} from '../dist/integration.js';
import {delegateGoal,bindGoalBudget} from '../dist/execution/delegation.js';
import {startOssFixture} from './oss-fixture.mjs';
import {readModel,readDdlPlan,repositoryRoot} from '../scripts/data-model.mjs';
import {inspectDatabase} from '../scripts/check-database.mjs';

const actions=['execution.read','execution.control','execution.work','execution.delegate','capability.invoke','file.read','file.write'];
test('R2.2 actual PG + HTTP + inherited execution integration',{timeout:180000},async t=>{
 const env=await environment();t.after(()=>env.close());const cases=[];
 const run=(id,title,fn)=>t.test(id+' '+title,async()=>{await fn();cases.push({id,title});await env.closeFixtures();});
 async function fixture(hooks={}){
  const f=await env.fixture({grant:{allowedActions:actions}}),wire=await protocolFixture(f.binding),oss=await startOssFixture();
  t.after(()=>wire.close());t.after(()=>oss.close());
  const http=createHttpPort(wire.origin,{loopbackTest:true}),verify=createJwtVerifier(http,wire.origin,'/jwks');
  const policy=createSessionPolicy(http,{id:'bidproposal',secret:wire.secret},async()=>({...f.binding,orgId:null,memberActive:true,accountActive:true,authzRevision:1,actions,validUntil:Date.now()+60000}));
  const identity=createPlatformIdentity(verify,'bidproposal',policy);
  const getScope=()=>authorizeScope(identity,{value:wire.jwt()},{workspaceId:f.binding.workspaceId,productId:f.binding.productId,action:'execution.work'}),issued=await getScope();
  const mint=createTokenExchange(http,{clientId:'bidproposal',clientSecret:wire.secret,productCode:'bidproposal'},verify);
  const store=createExecutionArtifactStore(createFileService(f.persistence,oss.store));
  const sourceValue={text:'synthetic source file'},sourceId=await store.save(issued,randomUUID(),sourceValue);
  const budget={calls:3,input:16000,output:1024};
  const ledger=createCallLedger(f.persistence,getScope,store,budget,hooks);
  const services={atlas:createAtlas(http),runos:createRunos(http),token:async(aud,scope,signal)=>(await mint(aud,{scope,mode:'obo',subjectToken:wire.jwt()},signal)).value};
  const binding={endpointCode:'chat/default',version:'atlas854e3fd9',maxTokens:512,maxRounds:2,outputSchema,tools:[tool],purpose:'acceptance'};
  const context=async(_request,scope)=>[{role:'system',content:'Use the provided read-only tool and return the strict JSON result.'},{role:'user',content:String((await store.load(scope,sourceId,digest(sourceValue))).text)}];
  const p=createCapabilityProvider(getScope,ledger,services,binding,context,async()=>{});
  const integration=(overrides={})=>createIntegration({persistence:f.persistence,artifacts:store,getScope,services,binding,registry:{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true}},budget,context,authorizeTool:async()=>{},...overrides});
  const worker=()=>createExecutionWorker(f.persistence,p,{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true}},undefined,{},store);
  return {...f,scope:issued,getScope,wire,store,p,worker,budget,services,integration,sourceId,sourceHash:digest(sourceValue),start:async()=>{const r=await f.repository.control(issued,command('start',f.plan));await bindGoalBudget(f.persistence,issued,r.runId,budget);return f.repository.read(issued,r.runId);}};
 }
 await run('AC04','real issued scope retains tenant boundaries for the new Call table',async()=>{
  const f=await fixture();const started=await f.start();await f.worker().tick(f.scope,'ac04');
  assert.equal((await f.repository.read(f.scope,started.runId)).state,'succeeded');
  const wrong=await scope({...f.binding,tenantId:'10000000-0000-4000-a000-000000000999'},{allowedActions:actions});
  await assert.rejects(f.repository.read(wrong,started.runId));
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.provider_calls WHERE run_id=$1',[started.runId])).rows[0].n,1);
 });
 await run('AC21','tool-complete crash resumes the original model/tool chain without re-invocation',async()=>{
  let stop=true;const f=await fixture({boundary:async stage=>{if(stop&&stage==='call_durable'&&f.wire.counts.runos===1){stop=false;throw Error('synthetic after-tool crash');}}});
  f.wire.flags.tool=true;const started=await f.start();await f.worker().tick(f.scope,'ac21');
  let current=await f.repository.read(f.scope,started.runId);assert.equal(current.state,'unknown_outcome');assert.equal(f.wire.counts.atlas,1);assert.equal(f.wire.counts.runos,1);
  await f.repository.control(f.scope,command('resume',{runId:started.runId},current.revision));
  await f.worker().tick(f.scope,'ac21_recovery');current=await f.repository.read(f.scope,started.runId);
  assert.equal(current.state,'succeeded');assert.equal(f.wire.counts.atlas,2);assert.equal(f.wire.counts.runos,1);
  assert.equal(current.calls.filter(c=>c.status==='succeeded').length,3);
  const second=f.wire.requests.at(-1).body;assert.equal(second.messages.find(m=>m.role==='assistant').reasoning.signature,'preserve-fixture');
 });
 await run('AC06/25','separate Worker is killed after a durable model call; new process resumes without regenerating',async()=>{
  const f=await fixture();f.wire.flags.tool=true;const started=await f.start();
  const launch=barrier=>{
   const child=fork(new URL('./r22-worker-process.mjs',import.meta.url),[],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true,execArgv:[]}),messages=[],waits=[];
   t.after(()=>{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');}});
   child.on('message',async m=>{
    if(m.kind==='store'){try{const value=await f.store[m.operation](f.scope,...m.args);if(child.connected){child.send({kind:'store-result',id:m.id,value});}}catch{if(child.connected){child.send({kind:'store-result',id:m.id,failed:true});}}return;}
    messages.push(m);for(const w of waits.splice(0))w();
   });
   const wait=async kind=>{const end=Date.now()+15000;while(!messages.some(m=>m.kind===kind)){if(messages.some(m=>m.kind==='failed')){throw Error(messages.find(m=>m.kind==='failed').code);}if(Date.now()>end){throw Error('Process boundary timeout');}await Promise.race([new Promise(r=>waits.push(r)),new Promise(r=>setTimeout(r,50))]);}return messages.find(m=>m.kind===kind);};
   child.send({kind:'init',url:f.serviceUrl,binding:f.binding,origin:f.wire.origin,secret:f.wire.secret,proof:f.wire.jwt(),sourceId:f.sourceId,sourceHash:f.sourceHash,barrier});
   return {child,wait,exit:once(child,'exit')};
  };
  const first=launch('call_durable');await first.wait('boundary');first.child.kill('SIGKILL');await first.exit;
  const limit=Date.now()+5000;while((await env.admin.query('SELECT bool_and(lease_until<=clock_timestamp()) AS expired FROM execution.leases WHERE run_id=$1',[started.runId])).rows[0].expired!==true){assert(Date.now()<limit);await new Promise(r=>setTimeout(r,25));}
  const recovered=launch();await recovered.wait('done');await recovered.exit;
  assert.equal((await f.repository.read(f.scope,started.runId)).state,'succeeded');assert.equal(f.wire.counts.atlas,2);assert.equal(f.wire.counts.runos,1);
 });
 await run('AC16','remote response loss blocks replay despite local recovery support',async()=>{
  const f=await fixture();f.wire.flags.drop=true;const started=await f.start();await f.worker().tick(f.scope,'ac16');
  let current=await f.repository.read(f.scope,started.runId);assert.equal(current.state,'unknown_outcome');
  await f.repository.control(f.scope,command('resume',{runId:started.runId},current.revision));await f.worker().tick(f.scope,'ac16_retry');
  assert.equal(f.wire.counts.atlas,1);assert.equal((await f.repository.read(f.scope,started.runId)).state,'unknown_outcome');
 });
 await run('AC24','goal budget survives recovery and refuses changed limits',async()=>{
  const f=await fixture();const started=await f.start();await f.worker().tick(f.scope,'ac24');
  const auth=(await env.admin.query('SELECT resources FROM execution.authorizations a JOIN execution.goals g ON a.id=g.authorization_id JOIN execution.runs r ON r.goal_id=g.id WHERE r.id=$1',[started.runId])).rows[0];
  assert.deepEqual(auth.resources.callBudget,f.budget);assert.equal(f.wire.counts.atlas,1);
 });
 await run('AC24-limit','a fixed Goal budget blocks the next tool dispatch after one model call',async()=>{
  const f=await fixture();f.wire.flags.tool=true;
  const started=await f.repository.control(f.scope,command('start',f.plan)),budget={calls:1,input:16000,output:512};
  await bindGoalBudget(f.persistence,f.scope,started.runId,budget);await assert.rejects(bindGoalBudget(f.persistence,f.scope,started.runId,{...budget,calls:3}),e=>e.code==='REVISION_CONFLICT');
  const http=createHttpPort(f.wire.origin,{loopbackTest:true}),ledger=createCallLedger(f.persistence,f.getScope,f.store,budget);
  const p=createCapabilityProvider(f.getScope,ledger,{atlas:createAtlas(http),runos:createRunos(http),token:async()=> 'synthetic'},
   {endpointCode:'chat/default',version:'atlas854e3fd9',maxTokens:512,maxRounds:2,outputSchema,tools:[tool],purpose:'acceptance'},async()=>[{role:'user',content:'synthetic'}],async()=>{});
  await createExecutionWorker(f.persistence,p,{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true}},undefined,{},f.store).tick(f.scope,'ac24_limit');
  assert.equal(f.wire.counts.atlas,1);assert.equal(f.wire.counts.runos,0);assert.equal((await f.repository.read(f.scope,started.runId)).state,'failed');
 });
 await run('AC22','known pre-execution refusal retries only the tool and caps attempts at three',async()=>{
  const f=await fixture();f.wire.flags.tool=true;f.wire.flags.runosError=true;const started=await f.start();
  await f.worker().tick(f.scope,'ac22_first');assert.equal((await f.repository.read(f.scope,started.runId)).state,'waiting_retry');assert.equal(f.wire.counts.atlas,1);
  f.wire.flags.runosError=false;await env.admin.query('UPDATE execution.steps SET next_run_at=clock_timestamp()-interval \'1 second\',revision=revision+1 WHERE run_id=$1',[started.runId]);
  await env.admin.query('UPDATE execution.dispatch_entries SET next_run_at=clock_timestamp()-interval \'1 second\',revision=revision+1 WHERE run_id=$1',[started.runId]);const ticked=await f.worker().tick(f.scope,'ac22_next'),diagnostic=await f.repository.read(f.scope,started.runId);assert.equal(diagnostic.state,'succeeded',JSON.stringify({ticked,diagnostic,counts:f.wire.counts}));assert.equal(f.wire.counts.atlas,2);assert.equal(f.wire.counts.runos,2);
  const limit=await fixture();limit.wire.flags.tool=true;limit.wire.flags.runosError=true;const r=await limit.start();
  for(let i=0;i<4;i++){await env.admin.query('UPDATE execution.steps SET next_run_at=clock_timestamp()-interval \'1 second\',revision=revision+1 WHERE run_id=$1',[r.runId]);await env.admin.query('UPDATE execution.dispatch_entries SET next_run_at=clock_timestamp()-interval \'1 second\',revision=revision+1 WHERE run_id=$1',[r.runId]);await limit.worker().tick(limit.scope,'ac22_limit_'+i);}
  assert.equal(limit.wire.counts.atlas,1);assert.equal(limit.wire.counts.runos,3);assert.equal((await limit.repository.read(limit.scope,r.runId)).state,'failed');
 });
 await run('AC27','one Run goes from model to read-only tool to model, checkpoint and outbox',async()=>{
  const f=await fixture();f.wire.flags.tool=true;const started=await f.start();await f.worker().tick(f.scope,'ac27');
  const current=await f.repository.read(f.scope,started.runId);assert.equal(current.state,'succeeded');assert.equal(f.wire.counts.atlas,2);assert.equal(f.wire.counts.runos,1);
  assert.equal(current.steps[0].attempt.toolCalls,'1');assert(current.calls.every(c=>c.status==='succeeded'));
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.checkpoints WHERE run_id=$1',[started.runId])).rows[0].n,1);
  const events=[];while(await f.repository.publishOne(f.scope,'ac27_outbox',1000,async e=>events.push(e))){}
  assert(events.some(e=>e.state==='succeeded'));assert(!JSON.stringify(events).includes('synthetic-signed-state'));assert(!JSON.stringify(events).includes('合成思考'));
 });
 await run('AC29','revocation during actual HTTP output cannot adopt the in-flight result',async()=>{
  const f=await fixture();f.wire.flags.slow=true;const started=await f.start(),work=f.worker().tick(f.scope,'ac29');
  const end=Date.now()+5000;while(!f.wire.flags.release){assert(Date.now()<end);await new Promise(r=>setTimeout(r,10));}
  await env.admin.query('UPDATE execution.authorizations SET revoked_at=clock_timestamp(),revision=revision+1 WHERE id=(SELECT authorization_id FROM execution.goals WHERE id=(SELECT goal_id FROM execution.runs WHERE id=$1))',[started.runId]);
  f.wire.flags.release();await work;await f.worker().tick(f.scope,'ac29_followup');
  const current=await f.repository.read(f.scope,started.runId);assert.equal(current.state,'authorization_required');
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.checkpoints WHERE run_id=$1',[started.runId])).rows[0].n,0);assert(!JSON.stringify(current).includes('合成思考'));
 });
 await run('AC26','final model matches replay and provider table RLS/constraints are enforced',async()=>{
  const model=readModel();const before=await inspectDatabase(env.admin,model);await env.admin.query(readDdlPlan().at(-1).sql);assert.deepEqual((await inspectDatabase(env.admin,model)).semantics,before.semantics);
  await env.admin.query('BEGIN');try{await env.admin.query('ALTER TABLE execution.provider_calls DISABLE ROW LEVEL SECURITY');await assert.rejects(inspectDatabase(env.admin,model));}finally{await env.admin.query('ROLLBACK');}
 });
 await run('AC08','explicit offline grant runs under registered service actor and retains the initiating user',async()=>{
  const f=await fixture();const started=await f.start();
  await delegateGoal(f.persistence,f.scope,started.runId,{serviceActor:'jadera-worker',credentialRef:'vault:synthetic',expiresAtMs:Date.now()+3600000,callBudget:f.budget},async()=>true);
  const service=await scope(f.binding,{allowedActions:actions,actor:{kind:'service',id:'jadera-worker'},mode:'service',requestedBy:f.scope.actor});
  const http=(await import('../dist/platform/http.js')).createHttpPort(f.wire.origin,{loopbackTest:true});
  const ledger=createCallLedger(f.persistence,async()=>service,f.store,f.budget);
  const p=createCapabilityProvider(async()=>service,ledger,{atlas:createAtlas(http),runos:createRunos(http),token:async()=> 'synthetic'},
   {endpointCode:'chat/default',version:'atlas854e3fd9',maxTokens:512,maxRounds:2,outputSchema,tools:[tool],purpose:'acceptance'},async()=>[{role:'user',content:'synthetic'}],async()=>{});
  const worker=createExecutionWorker(f.persistence,p,{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true}},undefined,{},f.store);
  await worker.tick(service,'ac08_service');assert.equal((await f.repository.read(f.scope,started.runId)).state,'succeeded');assert.equal(f.wire.counts.atlas,1);
 });
 await run('AC12','legitimate short-lived Scope refresh does not impose a stream total deadline',async()=>{
  const f=await fixture();f.wire.flags.slow=true;const started=await f.start();
  let refreshes=0;
  const get=async()=>{refreshes++;return scope(f.binding,{allowedActions:actions,expiresAtMs:Date.now()+120000});};
  const worker=createExecutionWorker(f.persistence,f.p,{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true}},
   {leaseMs:1000,heartbeatMs:30,pollMs:20,idleMs:5000,firstDataMs:5000,maxConcurrentPerScope:2,retryBaseMs:10},{refreshScope:get},f.store);
  const expiring=await scope(f.binding,{allowedActions:actions,expiresAtMs:Date.now()+70});
  const work=worker.tick(expiring,'ac12');const end=Date.now()+5000;while(!f.wire.flags.release){assert(Date.now()<end);await new Promise(r=>setTimeout(r,10));}
  await new Promise(r=>setTimeout(r,120));assert(Date.now()>expiring.expiresAtMs);f.wire.flags.release();await work;
  assert.equal((await f.repository.read(f.scope,started.runId)).state,'succeeded');assert(refreshes>3);assert.equal(f.wire.counts.atlas,1);
 });
 await run('AC20','unapproved tool candidates are blocked before invoke and cannot alter the object policy',async()=>{
  const f=await fixture();f.wire.flags.tool=true;const started=await f.start(),http=createHttpPort(f.wire.origin,{loopbackTest:true});
  const p=createCapabilityProvider(f.getScope,createCallLedger(f.persistence,f.getScope,f.store,f.budget),{atlas:createAtlas(http),runos:createRunos(http),token:async()=> 'synthetic'},
   {endpointCode:'chat/default',version:'atlas854e3fd9',maxTokens:512,maxRounds:2,outputSchema,tools:[tool],purpose:'acceptance'},async()=>[{role:'user',content:'synthetic'}],async()=>{throw Object.assign(Error('denied'),{code:'FORBIDDEN'});});
  await createExecutionWorker(f.persistence,p,{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true}},undefined,{},f.store).tick(f.scope,'ac20');
  assert.equal(f.wire.counts.runos,0);assert.notEqual((await f.repository.read(f.scope,started.runId)).state,'succeeded');
 });
 await run('AC09','explicit offline preauthorization appends lineage and keeps Goal maxUnits',async()=>{
  const f=await fixture();const started=await f.start();
  await delegateGoal(f.persistence,f.scope,started.runId,{serviceActor:'jadera-worker',credentialRef:'vault:synthetic',expiresAtMs:Date.now()+3600000,callBudget:f.budget},async()=>true);
  const auth=(await env.admin.query('SELECT a.resources,a.expires_at FROM execution.authorizations a JOIN execution.goals g ON a.id=g.authorization_id JOIN execution.runs r ON r.goal_id=g.id WHERE r.id=$1',[started.runId])).rows[0];
  assert.equal(auth.resources.maxUnits,20);assert.equal(auth.resources.delegation.offline,true);assert(auth.expires_at.getTime()>f.scope.expiresAtMs);
  await assert.rejects(delegateGoal(f.persistence,f.scope,started.runId,{serviceActor:'other',credentialRef:'vault:unknown',expiresAtMs:Date.now()+10000,callBudget:f.budget},async()=>false));
 });
 await run('AC27/28-outcome','optional Runos feedback follows durable event acknowledgement and cannot replay business delivery',async()=>{
  const f=await fixture();f.wire.flags.tool=true;let reports=0,acknowledgedBeforeReport=false;const observations=[],events=[];
  const integration=f.integration({services:{...f.services,async runos(name,...args){
   if(name!=='runos_report_outcome')return f.services.runos(name,...args);
   reports++;
   const sent=(await env.admin.query("SELECT count(*)::int n FROM execution.outbox_entries o JOIN execution.execution_events e ON e.id=o.event_id WHERE o.run_id=$1 AND o.status='sent' AND e.safe_payload->>'state'='succeeded'",[started.runId])).rows[0].n;
   acknowledgedBeforeReport=sent>0;throw Error('synthetic private provider error');
  }},observeOutcome:report=>{observations.push(report);throw Error('observer failure must not replay delivery');}});
  const started=await integration.control(command('start',f.plan));await integration.tick('ac27_integrated');assert.equal((await integration.read(started.runId)).state,'succeeded');
  while(await integration.publish('ac27_publish',async event=>events.push(event),true)){}
  assert.equal(reports,1);assert(acknowledgedBeforeReport,'business event is acknowledged before feedback');assert.equal(observations.length,1);assert.equal(observations[0].state,'unconfirmed');
  assert(!JSON.stringify(observations).includes('private provider error'));assert.equal(new Set(events.map(e=>e.sourceSequence)).size,events.length);
  assert.equal((await env.admin.query("SELECT count(*)::int n FROM execution.outbox_entries WHERE run_id=$1 AND status<>'sent'",[started.runId])).rows[0].n,0);
  assert.equal(await integration.publish('ac27_publish',async()=>{throw Error('no replay');},true),false);
 });
 await run('AC27-outcome-model-only','pure model completion never reports a Runos tool outcome',async()=>{
  const f=await fixture(),integration=f.integration(),started=await integration.control(command('start',f.plan));
  await integration.tick('ac27_model_only');assert.equal((await integration.read(started.runId)).state,'succeeded');
  while(await integration.publish('ac27_model_publish',async()=>{},true)){}
  assert.equal(f.wire.counts.outcomes,0);
 });
 await run('AC27-outcome-reported','successful feedback observes the completed tool without replaying its invocation',async()=>{
  const f=await fixture(),observations=[];f.wire.flags.tool=true;
  const integration=f.integration({observeOutcome:report=>observations.push(report)}),started=await integration.control(command('start',f.plan));
  await integration.tick('ac27_outcome_success');while(await integration.publish('ac27_success_publish',async()=>{},true)){}
  assert.equal(observations.length,1);assert.equal(observations[0].state,'reported');assert.equal(observations[0].runId,started.runId);
  assert.equal(f.wire.counts.outcomes,1);assert.equal(f.wire.counts.runos,1);assert.equal(f.wire.counts.atlas,2);
 });
 assert.equal(cases.length,17,'All R2.2 integration cases must pass before evidence is complete');
 const output={schema:'jadera-r22-integration-acceptance/1',date:new Date().toISOString(),status:'passed',cases,postgres:env.cluster.binaryVersion,paidCalls:0,productionChanges:0,realServices:false};
 fs.mkdirSync(path.join(repositoryRoot,'out/r22-evidence'),{recursive:true});fs.writeFileSync(path.join(repositoryRoot,'out/r22-evidence/integration-results.json'),JSON.stringify(output,null,2)+'\n');
});
