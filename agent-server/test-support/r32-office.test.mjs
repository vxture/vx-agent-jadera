import {fork} from 'node:child_process';
import {once} from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import pg from 'pg';
import {r31Environment,actions} from './r31-fixtures.mjs';
import {createHttpPort} from '../dist/platform/http.js';
import {createOfficeClient} from '../dist/capabilities/office.js';
import {createOfficeWorkspace} from '../dist/documents/office.js';
import {createDocumentService} from '../dist/documents/service.js';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createExecutionRepository} from '../dist/execution/repository.js';
import {verifyOffice} from '../dist/documents/format.js';
import {officeFixture,officeBytes} from './r32-office-fixture.mjs';
import {bytesContent} from '../dist/objects/integrity.js';
import {scope,scoped} from './database-fixtures.mjs';
import {CloudError} from '../dist/errors.js';
import {settings,until} from './r21-fixtures.mjs';
const code=c=>e=>e?.code===c;
test('R3.2 Office protocol fixture with real PG/OSS/R2 recovery (not real engine)',{timeout:120000},async t=>{
 const env=await r31Environment(),wire=await officeFixture();t.after(async()=>{await wire.close();await env.close();});
 const f=await env.fixture(),s=f.scope,docs=createDocumentService(f.persistence,f.files),http=createHttpPort(wire.origin,{loopbackTest:true}),office=createOfficeClient(http,http,{documentOrigin:wire.origin,callbackOrigin:wire.origin,now:()=>wire.now.value});
 const storage=new Map(),vault={async put(k,id,v){storage.set(k+':'+id,structuredClone(v));},async read(k,id){return storage.get(k+':'+id)??null;}};
 let valid=true,grantLifetimeMs=600000;const authority=async ref=>{if(!valid||ref!=='fixture-credential')throw Object.assign(Error('revoked'),{code:'AUTH_EXPIRED'});return {scope:await scope(f.binding,{allowedActions:actions,expiresAtMs:Date.now()+grantLifetimeMs}),token:async()=> 'office-fixture'};};
 const opts={persistence:f.persistence,files:f.files,office,vault,origin:'https://synthetic.jadera.invalid',authority,worker:{...settings,retryBaseMs:1},now:()=>wire.now.value,observeFailure:code=>console.log('fixture office failure code',code)},workspace=createOfficeWorkspace(opts);
 const value=await f.setup();value.files.push(await f.upload(officeBytes(),'internal.docx','asset'));const p=await f.start(value),ctx={projectId:p.projectId,versionId:p.versionId},fileId=value.files[1].fileVersionId;
 await t.test('OOXML rejects encryption, mismatched type and ZIP corruption',()=>{
  verifyOffice(officeBytes(),'docx');verifyOffice(officeBytes('sheet','xlsx'),'xlsx');verifyOffice(officeBytes('slides','pptx'),'pptx');assert.throws(()=>verifyOffice(officeBytes(),'xlsx'));
  const bad=Buffer.from(officeBytes());bad.writeUInt16LE(1,6);bad.writeUInt16LE(1,bad.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]))+8);assert.throws(()=>verifyOffice(bad,'docx'));assert.throws(()=>verifyOffice(Buffer.from('not office'),'docx'));
 });
 const view=await workspace.create(s,'fixture-credential',fileId,ctx,'view','view-one');
 const edit=await workspace.create(s,'fixture-credential',fileId,ctx,'edit','edit-one');
 await t.test('per-session resource cache isolation, replay and shared editor lease',async()=>{
  assert.notEqual(view.editorConfig.document.key,edit.editorConfig.document.key);assert.equal(view.editorConfig.editorConfig.mode,'view');assert.equal(edit.editorConfig.editorConfig.mode,'edit');
  assert.equal((await workspace.create(s,'fixture-credential',fileId,ctx,'edit','edit-one')).sessionId,edit.sessionId);assert.equal(wire.counts.create,2);
  await assert.rejects(workspace.create(s,'fixture-credential',fileId,ctx,'edit','edit-two'),code('DOCUMENT_SESSION_BUSY'));
  const url=edit.editorConfig.document.url,grant=new URL(url).pathname.split('/').at(-1);assert.equal(Buffer.from((await workspace.content(grant)).bytes).compare(officeBytes()),0);assert.equal(Buffer.from((await workspace.content(grant)).bytes).compare(officeBytes()),0);
  await assert.rejects(workspace.read(await f.other(),edit.sessionId),code('FILE_NOT_FOUND'));
  const now=wire.now.value;wire.now.value+=360000;await workspace.renew(s,edit.sessionId);assert(wire.counts.renew>0);wire.now.value=now+8*3600000;await assert.rejects(workspace.renew(s,edit.sessionId),code('AUTH_EXPIRED'));assert.equal((await workspace.read(s,edit.sessionId)).editorConfig,null);wire.now.value=now;
 });
 const remote=([...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+edit.sessionId)).sessionId;
 await t.test('status 1 is activity; status 6 stores checkpoint without moving the base',async()=>{
  wire.event(remote,1);await workspace.collect(s,edit.sessionId);assert.equal((await workspace.read(s,edit.sessionId)).operations.length,0);
  wire.event(remote,6,officeBytes('checkpoint'));await workspace.collect(s,edit.sessionId);assert.equal((await workspace.read(s,edit.sessionId)).operations.length,1);
  await workspace.tick('fixture-credential','office-test');const state=await workspace.read(s,edit.sessionId);assert.equal(state.operations[0].status,'candidate',JSON.stringify((await env.admin.query('SELECT dispatch_state,outcome,error_code,error_kind FROM execution.attempts')).rows));assert.equal((await docs.meta(s,fileId,ctx)).currentFileVersionId,fileId);
  const row=await vault.read('office-session',edit.sessionId);assert(!JSON.stringify(state).includes('saveUrl'));assert(!JSON.stringify(state.operations).includes('office-fixture'));assert(row.remote);
 });
 await t.test('terminal event is durable; competing Workers create one immutable revision and receipt',async()=>{
  const bytes=officeBytes('final saved'),event=wire.event(remote,2,bytes);await workspace.close(s,edit.sessionId);await workspace.collect(s,edit.sessionId);
  const recovered=createOfficeWorkspace(opts);for(let i=0;i<5;i++)await Promise.all([workspace.tick('fixture-credential','worker-a'),recovered.tick('fixture-credential','worker-b')]);
  const state=await recovered.read(s,edit.sessionId),saved=state.operations.find(o=>o.status==='succeeded');assert(saved,JSON.stringify(state));assert.equal(state.status,'closed');
  const file=await docs.content(s,saved.candidate_file_version_id,ctx);assert.equal(createHash('sha256').update(file.bytes).digest('hex'),createHash('sha256').update(bytes).digest('hex'));
  assert.equal((await f.service.overview(s,p.projectId)).versions[0].configuration.files[1].fileVersionId,fileId);
  const receipts=await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1 AND provider_receipt_ref=$2',[edit.sessionId,event.eventId]);assert.equal(receipts.rows[0].n,1);
  await assert.rejects(workspace.content(new URL(edit.editorConfig.document.url).pathname.split('/').at(-1)),code('FILE_NOT_FOUND'));
  await until(async()=>{await recovered.tick('fixture-credential','settle-closed-poll');return env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE project_id=$1 AND active_slot',[p.projectId]);},r=>r.rows[0].n===0);
 });
 await t.test('ambiguous create is never resent; revocation blocks fetch/renew; no service fallback',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'other.docx','asset'));const project=await f.start(v),context={projectId:project.projectId,versionId:project.versionId};
  wire.flags.dropCreate=true;const before=wire.counts.create;await assert.rejects(workspace.create(s,'fixture-credential',v.files[1].fileVersionId,context,'view','ambiguous'),code('DOCUMENT_SESSION_UNKNOWN'));wire.flags.dropCreate=false;
  const state=await workspace.create(s,'fixture-credential',v.files[1].fileVersionId,context,'view','ambiguous');assert.equal(state.phase,'unknown');assert.equal(wire.counts.create,before+1);
  valid=false;await assert.rejects(workspace.renew(s,view.sessionId));await assert.rejects(workspace.content(new URL(view.editorConfig.document.url).pathname.split('/').at(-1)));valid=true;
 });
 await t.test('expired short execution grant is reasserted from the same live user without broadening budget',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'long-session.docx','asset'));const project=await f.start(v),context={projectId:project.projectId,versionId:project.versionId};
  const e=await workspace.create(s,'fixture-credential',v.files[1].fileVersionId,context,'edit','renew-grant'),remote=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId).sessionId;
  wire.event(remote,2,officeBytes('renewed grant save'));grantLifetimeMs=500;await workspace.collect(s,e.sessionId);grantLifetimeMs=600000;
  const op=(await workspace.read(s,e.sessionId)).operations[0],runId=(await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id;
  await new Promise(resolve=>setTimeout(resolve,600));
  let faultInjected=false;const recovered=createOfficeWorkspace({...opts,boundary:async phase=>{if(phase==='candidate_confirmed'&&!faultInjected){faultInjected=true;throw new CloudError('PERSISTENCE_FAILED');}}});
  const completed=await until(async()=>{await recovered.tick('fixture-credential','renewal-worker');return workspace.read(s,e.sessionId);},state=>state.status==='closed');
  assert(faultInjected);assert((await env.admin.query('SELECT count(*)::int n FROM execution.attempts WHERE run_id=$1 AND resumed_from_attempt_id IS NOT NULL',[runId])).rows[0].n>=1);
  assert.equal(completed.operations.length,1);assert.equal(completed.operations[0].id,op.id);assert.equal(completed.operations[0].status,'succeeded');
  assert.equal((await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id,runId);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[op.id])).rows[0].n,1);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,1);
  assert.equal((await env.admin.query('SELECT coalesce(sum(b.reserved_units),0)::int n FROM execution.budget_reservations b JOIN execution.authorizations a ON a.id=b.authorization_id JOIN execution.runs r ON r.goal_id=a.goal_id WHERE r.id=$1 AND b.status IN (\'reserved\',\'settled\',\'unknown\')',[runId])).rows[0].n,1);
  assert((await env.admin.query('SELECT count(*)::int n FROM execution.authorizations WHERE project_id=$1',[project.projectId])).rows[0].n>=2);
 });
 await t.test('killed Office Worker at download, upload, confirmation and both CAS boundaries resumes in a new process',async()=>{
  const f=await env.fixture(),s=f.scope,workspace=createOfficeWorkspace({...opts,persistence:f.persistence,files:f.files,authority:async()=>({scope:await scope(f.binding,{allowedActions:actions}),token:async()=> 'office-fixture'})}),docs=createDocumentService(f.persistence,f.files);
  for(const barrier of ['candidate_downloaded','candidate_uploaded','candidate_confirmed','adoption_committing','adoption_committed']){
   const v=await f.setup();v.files.push(await f.upload(officeBytes(),'process.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId};
   const e=await workspace.create(s,'fixture-credential',v.files[1].fileVersionId,c,'edit','process-'+barrier),remote=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId).sessionId;
   const event=wire.event(remote,2,officeBytes('durable '+barrier));await workspace.collect(s,e.sessionId);
   const op=(await workspace.read(s,e.sessionId)).operations[0],runId=(await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id;
   if(barrier==='candidate_downloaded')await env.admin.query("UPDATE execution.dispatch_entries SET next_run_at=clock_timestamp()+interval '1 second',revision=revision+1 WHERE run_id=$1",[runId]);
   const run=async(stop)=>{
    const child=fork(new URL('./r32-office-process.mjs',import.meta.url),[],{stdio:['ignore','ignore','ignore','ipc'],windowsHide:true,execArgv:[]});const exit=once(child,'exit');
    let timer;const result=new Promise((resolve,reject)=>{timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Office process condition timeout: '+barrier));},20000);child.on('message',async m=>{
     if(m.kind==='read'||m.kind==='put'){const value=await vault[m.kind](...m.args);if(child.connected)child.send({kind:'rpc',id:m.id,value:value??null});}
     else if(m.kind==='barrier'){clearTimeout(timer);child.kill('SIGKILL');resolve(m);}
     else if(m.kind==='done'){clearTimeout(timer);resolve(m);}
     else if(m.kind==='officeFailure')console.log('Office recovery provider code',m.code);
     else if(m.kind==='databaseFailure')console.log('Office recovery database code',m.code);
     else if(m.kind==='failed'){clearTimeout(timer);const facts=[];
      for(const [sql,params] of [
       ['SELECT observed_state,control_reason FROM execution.runs WHERE id=$1',[runId]],
       ['SELECT dispatch_state,outcome,error_code,error_kind,resumed_from_attempt_id IS NOT NULL AS recovery FROM execution.attempts WHERE run_id=$1 ORDER BY created_at',[runId]],
       ['SELECT status,error_code,candidate_file_version_id IS NOT NULL AS confirmed_candidate FROM document.document_operations WHERE id=$1',[op.id]]
      ])facts.push(await env.admin.query(sql,params));
      reject(Error(JSON.stringify({cut:barrier,phase:stop?'before_kill':'recovery',code:m.code,run:facts[0].rows,attempts:facts[1].rows,operation:facts[2].rows})));}
    });});
    child.send({kind:'init',url:f.serviceUrl,binding:f.binding,oss:f.oss.origin,office:wire.origin,barrier:stop,operationId:op.id,runId});try{return await result;}finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await exit;}
   };
   const stopped=await run(barrier);assert.equal(stopped.kind,'barrier',barrier);assert.equal(stopped.operationId,op.id);const downloads=wire.counts.download;if(barrier==='candidate_confirmed')wire.outputs.delete(new URL(event.saveUrl).pathname);
   await until(()=>env.admin.query('SELECT count(*)::int n FROM execution.leases WHERE run_id=$1 AND lease_until>clock_timestamp()',[runId]),result=>result.rows[0].n===0);
   const resumed=await run(null);assert.equal(resumed.kind,'done');assert.equal(resumed.runId,runId);assert.equal((await env.admin.query('SELECT observed_state FROM execution.runs WHERE id=$1',[runId])).rows[0].observed_state,'succeeded');
   const state=await workspace.read(s,e.sessionId);assert.equal(state.status,'closed');assert.equal(state.operations.filter(o=>o.status==='succeeded').length,1);
   assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1 AND provider_receipt_ref=$2',[e.sessionId,event.eventId])).rows[0].n,1);
   const saved=state.operations.find(o=>o.status==='succeeded');assert.equal(Buffer.from((await docs.content(s,saved.candidate_file_version_id,c)).bytes).compare(officeBytes('durable '+barrier)),0);
   assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[saved.candidate_file_version_id])).rows[0].n,1);
   if(barrier==='candidate_confirmed')assert.equal(wire.counts.download,downloads);
  }
 });
 await t.test('a real PG deadlock after candidate confirmation rolls back and resumes the same save',async t=>{
  const f=await env.fixture(),s=f.scope,failures=[],sqlStates=[],base=createPostgresPersistence({connectionString:f.serviceUrl,observeFailure:code=>sqlStates.push(code)});t.after(()=>base.close());
  const tracked={...base,async transaction(...args){try{return await base.transaction(...args);}catch(error){failures.push(error.code);throw error;}}};
  const localOpts={...opts,persistence:tracked,files:f.files,authority:async()=>({scope:await scope(f.binding,{allowedActions:actions}),token:async()=> 'office-fixture'})},local=createOfficeWorkspace(localOpts),docs=createDocumentService(f.persistence,f.files);
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'deadlock.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
  const e=await local.create(s,'fixture-credential',fileId,c,'edit','deadlock-save'),remote=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId).sessionId,bytes=officeBytes('resume after rollback'),event=wire.event(remote,2,bytes);await local.collect(s,e.sessionId);
  const op=(await local.read(s,e.sessionId)).operations[0],runId=(await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id;
  const blocker=new pg.Client({connectionString:f.serviceUrl});await blocker.connect();const blockerId=(await blocker.query('SELECT pg_backend_pid() pid')).rows[0].pid;
  let contention=Promise.resolve(),armed=true;
  const before=Number((await env.admin.query('SELECT deadlocks FROM pg_stat_database WHERE datname=current_database()')).rows[0].deadlocks);
  const blocked=createOfficeWorkspace({...localOpts,boundary:async phase=>{if(phase!=='adoption_committing'||!armed)return;armed=false;
   await blocker.query('BEGIN');await blocker.query("SELECT set_config('jadera.tenant_id',$1,true),set_config('jadera.workspace_id',$2,true),set_config('jadera.product_id',$3,true)",[s.tenantId,s.workspaceId,s.productId]);
   await blocker.query("SELECT set_config('jadera.actor_kind','user',true),set_config('jadera.actor_ref','usr_fixture',true)");
   await blocker.query('SELECT id FROM execution.runs WHERE id=$1 FOR UPDATE',[runId]);
   contention=(async()=>{await until(()=>env.admin.query('SELECT count(*)::int n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)) AND query LIKE $2',[blockerId,'%FROM execution.leases l JOIN execution.steps%']),r=>r.rows[0].n>0);await blocker.query('SELECT id FROM proposal.projects WHERE id=$1 FOR UPDATE',[p.projectId]);await blocker.query('COMMIT');})();void contention.catch(()=>{});
  }});
  try{
   await blocked.tick('fixture-credential','deadlock-worker');await contention;
   assert(sqlStates.includes('40P01'),JSON.stringify(sqlStates));assert(failures.includes('PERSISTENCE_FAILED'),JSON.stringify(failures));
   const waiting=await local.read(s,e.sessionId);assert.equal(waiting.status,'open');assert.equal(waiting.operations[0].status,'candidate');assert.equal(waiting.operations[0].candidate_file_version_id,op.id);assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,fileId);
   await until(()=>env.admin.query('SELECT deadlocks FROM pg_stat_database WHERE datname=current_database()'),r=>Number(r.rows[0].deadlocks)>before);
   await until(async()=>{await local.tick('fixture-credential','deadlock-recovery');return local.read(s,e.sessionId);},state=>state.status==='closed');
   assert.equal((await env.admin.query('SELECT observed_state FROM execution.runs WHERE id=$1',[runId])).rows[0].observed_state,'succeeded');assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1 AND provider_receipt_ref=$2',[e.sessionId,event.eventId])).rows[0].n,1);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[op.id])).rows[0].n,1);assert.equal(Buffer.from((await docs.content(s,op.id,c)).bytes).compare(bytes),0);
   console.log(JSON.stringify({case:'J32-27-deadlock',sqlState:'40P01',classified:'PERSISTENCE_FAILED',sameRunRecovered:true,uniqueVersionAndReceipt:true}));
  }finally{await blocker.query('ROLLBACK');await blocker.end();}
 });
 await t.test('interrupted candidate response stays recoverable and saves one exact revision on the same Run',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'interrupted.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
  const e=await workspace.create(s,'fixture-credential',fileId,c,'edit','interrupted-body'),remote=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId).sessionId;
  const bytes=officeBytes('complete after interrupted body'),event=wire.event(remote,2,bytes);await workspace.collect(s,e.sessionId);
  const op=(await workspace.read(s,e.sessionId)).operations[0],runId=(await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id,downloads=wire.counts.download;
  wire.interruptedDownloads.add(new URL(event.saveUrl).pathname);await workspace.tick('fixture-credential','interrupted-worker');
  const failedRead=await workspace.read(s,e.sessionId);assert.equal(failedRead.status,'open');assert.equal(failedRead.operations[0].status,'queued');assert.equal(failedRead.operations[0].candidate_file_version_id,null);
  assert.equal((await env.admin.query('SELECT observed_state FROM execution.runs WHERE id=$1',[runId])).rows[0].observed_state,'waiting_retry');
  assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,fileId);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,0);
  const save=await until(async()=>{await workspace.tick('fixture-credential','interrupted-recovery');return workspace.read(s,e.sessionId);},state=>state.status==='closed');
  assert.equal(save.operations.length,1);assert.equal(save.operations[0].id,op.id);assert.equal((await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id,runId);assert.equal(save.operations[0].status,'succeeded');assert.equal(wire.counts.download,downloads+2);
  assert.equal((await env.admin.query('SELECT observed_state FROM execution.runs WHERE id=$1',[runId])).rows[0].observed_state,'succeeded');
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[op.id])).rows[0].n,1);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1 AND provider_receipt_ref=$2',[e.sessionId,event.eventId])).rows[0].n,1);
  assert.equal(Buffer.from((await docs.content(s,op.id,c)).bytes).compare(bytes),0);assert.equal((await f.service.overview(s,p.projectId)).versions[0].configuration.files[1].fileVersionId,fileId);
 });
 await t.test('Worker idle stop closes the download and late bytes cannot create a candidate; same Run resumes',async()=>{
  const f=await env.fixture(),s=f.scope;let downloadSettled=false;
  const local=createOfficeWorkspace({...opts,persistence:f.persistence,files:f.files,authority:async()=>({scope:await scope(f.binding,{allowedActions:actions}),token:async()=> 'office-fixture'}),office:{...office,async fetchCandidate(...args){try{return await office.fetchCandidate(...args);}finally{downloadSettled=true;}}}}),docs=createDocumentService(f.persistence,f.files),execution=createExecutionRepository(f.persistence,{});
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'idle-stop.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
  const e=await local.create(s,'fixture-credential',fileId,c,'edit','idle-stop'),remote=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId).sessionId,bytes=officeBytes('resumed complete save'),event=wire.event(remote,2,bytes);await local.collect(s,e.sessionId);
  const op=(await local.read(s,e.sessionId)).operations[0],runId=(await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id;
  let release,started,finished,transportClosed=false;const ready=new Promise(r=>started=r),done=new Promise(r=>finished=r),held=new Promise(r=>release=r);
  wire.heldDownloads.set(new URL(event.saveUrl).pathname,{started,release:held,closed:()=>{transportClosed=true;},finished});
  const work=local.tick('fixture-credential','idle-stop-worker');
  try{
   await ready;await work;assert.equal((await execution.read(s,runId)).state,'unknown_outcome');
   await until(async()=>transportClosed&&downloadSettled,v=>v,{timeout:2000});
   release();await done;assert.equal((await local.read(s,e.sessionId)).operations[0].candidate_file_version_id,null);
   assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.upload_intents WHERE id=$1',[op.id])).rows[0].n,0);assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,fileId);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,0);
   const state=await execution.read(s,runId);await execution.control(s,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:randomUUID(),expectedRevision:String(state.revision),operation:'resume',payload:{runId}});
   await until(async()=>{await local.tick('fixture-credential','idle-resume-worker');return execution.read(s,runId);},r=>r.state==='succeeded');
   assert.equal(Buffer.from((await docs.content(s,op.id,c)).bytes).compare(bytes),0);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[op.id])).rows[0].n,1);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,1);assert.equal((await f.service.overview(s,p.projectId)).versions[0].configuration.files[1].fileVersionId,fileId);
   console.log(JSON.stringify({case:'J32-28-idle-stop',transportClosed:true,noLateCandidate:true,sameRunResumed:true,uniqueVersionAndReceipt:true}));
  }finally{release();await done;await work;}
 });
 await t.test('stopping after confirmation preserves the candidate and resumes one save without redownloading',async()=>{
  const f=await env.fixture(),s=f.scope,stop=new AbortController();let armed=true;
  const local=createOfficeWorkspace({...opts,persistence:f.persistence,files:f.files,authority:async()=>({scope:await scope(f.binding,{allowedActions:actions}),token:async()=> 'office-fixture'}),boundary:async phase=>{if(armed&&phase==='candidate_confirmed'){armed=false;stop.abort();}}}),docs=createDocumentService(f.persistence,f.files),execution=createExecutionRepository(f.persistence,{});
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'stop-confirmed.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
  const e=await local.create(s,'fixture-credential',fileId,c,'edit','stop-confirmed'),remote=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId).sessionId,bytes=officeBytes('keep confirmed candidate');wire.event(remote,2,bytes);await local.collect(s,e.sessionId);
  const op=(await local.read(s,e.sessionId)).operations[0],runId=(await env.admin.query('SELECT run_id FROM document.document_operations WHERE id=$1',[op.id])).rows[0].run_id;
  await local.tick('fixture-credential','stop-after-confirm',stop.signal);const state=await execution.read(s,runId),candidate=await local.read(s,e.sessionId),downloads=wire.counts.download;
  assert.equal(state.state,'unknown_outcome');assert.equal(candidate.status,'open');assert.equal(candidate.operations[0].status,'candidate');assert.equal(candidate.operations[0].candidate_file_version_id,op.id);assert.equal(Buffer.from((await docs.content(s,op.id,c)).bytes).compare(bytes),0);assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,fileId);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,0);
  await execution.control(s,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:randomUUID(),expectedRevision:String(state.revision),operation:'resume',payload:{runId}});await until(async()=>{await local.tick('fixture-credential','resume-confirmed');return execution.read(s,runId);},r=>r.state==='succeeded');
  assert.equal(wire.counts.download,downloads);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[op.id])).rows[0].n,1);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,1);
  console.log(JSON.stringify({case:'J32-27-stop-confirmed',candidateRetained:true,noRedownload:true,sameRunResumed:true,uniqueVersionAndReceipt:true}));
 });
 await t.test('reordered checkpoints and exact terminal replays create one final revision',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'reordered.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
  const e=await workspace.create(s,'fixture-credential',fileId,c,'edit','reordered'),row=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId);
  wire.event(row.sessionId,6,officeBytes('checkpoint one'));wire.event(row.sessionId,6,officeBytes('checkpoint two'));const final=wire.event(row.sessionId,2,officeBytes('actual final'));
  row.events.reverse();row.events.push({...final});await workspace.collect(s,e.sessionId);await workspace.collect(s,e.sessionId);
  for(let i=0;i<6;i++)await workspace.tick('fixture-credential','reordered-worker');
  const state=await workspace.read(s,e.sessionId);assert.equal(state.operations.length,3);assert.equal(state.operations.filter(o=>o.status==='candidate').length,2);assert.equal(state.operations.filter(o=>o.status==='succeeded').length,1);
  const saved=state.operations.find(o=>o.status==='succeeded');assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,saved.candidate_file_version_id);assert.equal(Buffer.from((await docs.content(s,saved.candidate_file_version_id,c)).bytes).compare(officeBytes('actual final')),0);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,1);
 });
 await t.test('contradictory final receipts and a full event window cannot choose or overwrite a revision',async()=>{
  for(const kind of ['two-finals','no-change-and-save','full-window','stale-time']){
   const v=await f.setup();v.files.push(await f.upload(officeBytes(),kind+'.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
   const e=await workspace.create(s,'fixture-credential',fileId,c,'edit',kind),row=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId);
   const final=wire.event(row.sessionId,2);if(kind==='two-finals')wire.event(row.sessionId,2);if(kind==='no-change-and-save')wire.event(row.sessionId,4);if(kind==='full-window')for(let i=0;i<63;i++)wire.event(row.sessionId,6);if(kind==='stale-time')final.receivedAt='2020-01-01T00:00:00.000Z';
   await assert.rejects(workspace.collect(s,e.sessionId),code(kind==='full-window'?'CAPABILITY_OUTCOME_UNKNOWN':'CAPABILITY_PROTOCOL'));
   const state=await workspace.read(s,e.sessionId);assert.equal(state.status,'failed');assert.equal(state.phase,'failed');assert.equal(state.operations.length,0);assert.equal(state.editorConfig,null);assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,fileId);
  }
 });
 await t.test('expired temporary save URL records failure without retries, false logout or pointer movement',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'expired-source.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
  const e=await workspace.create(s,'fixture-credential',fileId,c,'edit','expired-source'),row=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId),event=wire.event(row.sessionId,2);
  await workspace.collect(s,e.sessionId);wire.outputs.delete(new URL(event.saveUrl).pathname);const downloads=wire.counts.download;for(let i=0;i<3;i++)await workspace.tick('fixture-credential','expired-worker');
  const state=await workspace.read(s,e.sessionId);assert.equal(state.status,'failed');assert.equal(state.operations[0].error_code,'DOCUMENT_SAVE_UNAVAILABLE');assert.equal(wire.counts.download,downloads+1);assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,fileId);
  assert((await workspace.create(s,'fixture-credential',fileId,c,'edit','expired-source-new-editor')).editorConfig);
 });
 await t.test('a conflicting receipt arriving during download blocks CAS and retains the confirmed candidate',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'late-conflict.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId},fileId=v.files[1].fileVersionId;
  const e=await workspace.create(s,'fixture-credential',fileId,c,'edit','late-conflict'),row=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId);wire.event(row.sessionId,2,officeBytes('first final'));await workspace.collect(s,e.sessionId);
  const late=createOfficeWorkspace({...opts,boundary:async phase=>{if(phase==='candidate_confirmed')wire.event(row.sessionId,2,officeBytes('ambiguous second final'));}});await late.tick('fixture-credential','late-conflict-worker');
  const state=await workspace.read(s,e.sessionId);assert.equal(state.operations[0].error_code,'CAPABILITY_PROTOCOL');assert.equal(state.status,'failed');assert.equal((await docs.meta(s,fileId,c)).currentFileVersionId,fileId);assert.equal(Buffer.from((await docs.content(s,state.operations[0].candidate_file_version_id,c)).bytes).compare(officeBytes('first final')),0);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,0);
 });
 await t.test('activity, no-change close and explicit save errors never create successful receipts',async()=>{
  for(const status of [3,4,7]){
   const v=await f.setup();v.files.push(await f.upload(officeBytes(),'status-'+status+'.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId};
   const e=await workspace.create(s,'fixture-credential',v.files[1].fileVersionId,c,'edit','status-'+status),row=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId);wire.event(row.sessionId,status);const state=await workspace.collect(s,e.sessionId);
   assert.equal(state.status,status===4?'closed':'failed');assert.equal(state.phase,status===4?'closed':'failed');assert.equal(state.operations.length,0);assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[e.sessionId])).rows[0].n,0);
  }
 });
 await t.test('a caller upload at the operation UUID cannot impersonate an Office save',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'reserved.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId};
  const e=await workspace.create(s,'fixture-credential',v.files[1].fileVersionId,c,'edit','reserved-candidate'),remote=[...wire.sessions.values()].find(x=>x.resourceId==='jadera-'+e.sessionId).sessionId;
  wire.event(remote,2,officeBytes('authoritative bytes'));await workspace.collect(s,e.sessionId);const op=(await workspace.read(s,e.sessionId)).operations[0],bytes=officeBytes('caller substitution');
  await f.files.prepare(s,{id:op.id,name:'reserved.docx',mime:'text/markdown',sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,purpose:'asset',origin:'internal'});await f.files.upload(s,op.id,bytesContent(bytes));await f.files.confirm(s,op.id);
  for(let i=0;i<8;i++)await workspace.tick('fixture-credential','reserved-worker');const state=await workspace.read(s,e.sessionId);assert.equal(state.operations[0].status,'failed');assert.equal((await docs.meta(s,v.files[1].fileVersionId,c)).currentFileVersionId,v.files[1].fileVersionId);
 });
 await t.test('same actor can restore a closed browser credential family; other actors cannot',async()=>{
  const v=await f.setup();v.files.push(await f.upload(officeBytes(),'resume.docx','asset'));const p=await f.start(v),c={projectId:p.projectId,versionId:p.versionId};
  const e=await workspace.create(s,'fixture-credential',v.files[1].fileVersionId,c,'view','resume');
  await assert.rejects(workspace.resume(await f.other(),e.sessionId,'fixture-credential'),code('FILE_NOT_FOUND'));
  assert.equal((await workspace.resume(s,e.sessionId,'fixture-credential')).sessionId,e.sessionId);
 });
 await t.test('strict remote binding, mode, timestamp and save origin reject',async()=>{
  const input={resourceId:'synthetic',version:randomUUID(),title:'example.docx',fileType:'docx',mode:'view',downloadUrl:'https://synthetic.invalid/file',aclRevision:'1'};
  wire.flags.badBinding=true;await assert.rejects(office.create('office-fixture',input),code('CAPABILITY_PROTOCOL'));wire.flags.badBinding=false;
  wire.flags.modeWrong=true;await assert.rejects(office.create('office-fixture',input),code('CAPABILITY_PROTOCOL'));wire.flags.modeWrong=false;
  for(const url of ['https://untrusted.invalid/cache/files/result','file:///cache/files/result',wire.origin+'/oidc/token',wire.origin+'/cache/files/%2fsecret'])await assert.rejects(office.fetchCandidate(url,new AbortController().signal),code('CAPABILITY_PROTOCOL'));
 });
});
