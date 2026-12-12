import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {scope} from './database-fixtures.mjs';
import {r31Environment} from './r31-fixtures.mjs';
import {settings} from './r21-fixtures.mjs';
import {createHttpPort} from '../dist/platform/http.js';
import {createSharedOfficeClient} from '../dist/capabilities/documents.js';
import {createDocumentEventVerifier} from '../dist/capabilities/document-events.js';
import {createDocumentResourceGrants} from '../dist/documents/resource-grant.js';
import {createSharedOfficeWorkspace} from '../dist/documents/shared-office.js';
import {createDocumentService} from '../dist/documents/service.js';
import {sharedDocumentsFixture} from './shared-documents-fixture.mjs';
import {officeBytes} from './r32-office-fixture.mjs';

async function fixture(t,extra={}){
 const env=await r31Environment();t.after(()=>env.close());const f=await env.fixture(),wire=await sharedDocumentsFixture({binding:f.binding});t.after(()=>wire.close());
 const masterKey=randomBytes(32).toString('hex'),http=createHttpPort(wire.origin,{loopbackTest:true}),office=createSharedOfficeClient(http,http,{documentOrigin:wire.origin,engineOrigin:wire.origin}),events=createDocumentEventVerifier({issuer:wire.origin,product:'jadera',publicKeys:office.publicKeys}),grants=createDocumentResourceGrants(masterKey);
 const value=await f.setup();value.files.push(await f.upload(officeBytes(),'internal.docx','asset'));const p=await f.start(value),ctx={projectId:p.projectId,versionId:p.versionId},file=value.files[1].fileVersionId;
 let login=true;const observed=createPostgresPersistence({connectionString:f.serviceUrl,observeFailure:code=>console.log('SHARED_SAVE_SQLSTATE',code)});t.after(()=>observed.close());const options={persistence:observed,files:f.files,office,events,grants,origin:'https://synthetic.jadera.invalid',channel:'stable',authority:async()=>{if(!login)throw Error('Login ended');return {scope:f.scope,token:async()=> 'fixture-only'};},worker:{...settings,idleMs:10000,firstDataMs:10000},...extra},compose=()=>createSharedOfficeWorkspace(options),workspace=compose(),docs=createDocumentService(f.persistence,f.files);
 const edit=await workspace.create(f.scope,'credential',file,ctx,'edit',randomUUID()),remote=[...wire.sessions.values()].find(r=>r.mode==='edit'),token=new URL(remote.saveCallbackUrl).pathname.split('/').at(-1);
 return {...f,...p,ctx,file,wire,workspace,docs,edit,remote,token,options,masterKey,admin:env.admin,compose,logout(){login=false;},deliver(event,ws=workspace,overrides){const v=wire.signed(event,overrides);return ws.receive(token,v.raw,v.headers);}};
}

test('Shared Office push checkpoints/final save survive login loss and replay without remote polling',{timeout:120000},async t=>{
 const f=await fixture(t);f.logout();assert.equal((await f.workspace.content(f.token)).bytes.length,officeBytes().length);
 const checkpoint=f.wire.event(f.remote.sessionId,6,officeBytes('checkpoint')),ack=await f.deliver(checkpoint);assert.equal(ack.saved,true);assert.equal((await f.docs.meta(f.scope,f.file,f.ctx)).currentFileVersionId,f.file);const downloads=f.wire.counts.download;
 assert.deepEqual(await f.deliver(checkpoint,f.compose()),ack);assert.equal(f.wire.counts.download,downloads);
 const final=f.wire.event(f.remote.sessionId,2,officeBytes('final')),saved=await f.deliver(final,f.compose());assert.equal(saved.saved,true);assert.equal((await f.docs.meta(f.scope,f.file,f.ctx)).currentFileVersionId,saved.version);assert.deepEqual(await f.deliver(final),saved);assert.equal(f.wire.counts.legacy,0);
 assert.equal((await f.docs.content(f.scope,saved.version,f.ctx)).bytes.length,officeBytes('final').length);assert.equal((await f.workspace.read(f.scope,f.edit.sessionId)).status,'closed');

});

test('Shared Office rejects forged events and cross-resource bindings without downloading',{timeout:120000},async t=>{
 const f=await fixture(t),e=f.wire.event(f.remote.sessionId,2),v=f.wire.signed(e);
 await assert.rejects(f.workspace.receive(f.token,Buffer.from('{}'),v.headers),{code:'FORBIDDEN'});
 await assert.rejects(f.deliver({...e,tenant_id:randomUUID()}),{code:'FORBIDDEN'});
 await assert.rejects(f.deliver({...e,sessionId:randomUUID()}),{code:'FORBIDDEN'});
 await assert.rejects(f.deliver(e,f.workspace,{aud:'another-product'}),{code:'FORBIDDEN'});
 await assert.rejects(f.workspace.receive(f.token.slice(0,-2)+'XX',v.raw,v.headers),{code:'FORBIDDEN'});
 assert.equal(f.wire.counts.download,0);await f.workspace.revoke(f.scope,f.edit.sessionId);await assert.rejects(f.deliver(e),{code:'FORBIDDEN'});
});

test('Shared Office concurrent revision keeps the durable saved copy as conflict',{timeout:120000},async t=>{
 const f=await fixture(t);await f.persistence.transaction(f.scope,'document.edit',async t=>{const {queryStatement}=await import('../dist/persistence/session.js');const b=(await queryStatement(t,'docProjectBinding',[f.projectId,f.versionId,f.file])).rows[0];await queryStatement(t,'docEditRelease',[b.id,f.edit.sessionId,'1']);});
 const e=f.wire.event(f.remote.sessionId,2,officeBytes('conflict')),saved=await f.deliver(e);assert.equal(saved.saved,true);assert.equal((await f.docs.meta(f.scope,f.file,f.ctx)).currentFileVersionId,f.file);assert.equal((await f.workspace.read(f.scope,f.edit.sessionId)).operations[0].status,'conflict');assert.equal((await f.docs.content(f.scope,saved.version,f.ctx)).bytes.length,officeBytes('conflict').length);
});

test('Shared Office known object checkpoint resumes after injected failure without duplicate revision',{timeout:120000},async t=>{
 let cut=true;const f=await fixture(t,{boundary:async phase=>{if(cut&&phase==='candidate_confirmed'){cut=false;throw Error('Synthetic process boundary');}}}),e=f.wire.event(f.remote.sessionId,2,officeBytes('resume'));
 await assert.rejects(f.deliver(e));const saved=await f.deliver(e,f.compose());assert.equal(saved.saved,true);assert.equal(f.wire.counts.download,1);assert.equal((await f.workspace.read(f.scope,f.edit.sessionId)).operations.length,1);
 assert.equal(createHash('sha256').update((await f.docs.content(f.scope,saved.version,f.ctx)).bytes).digest('hex'),createHash('sha256').update(officeBytes('resume')).digest('hex'));
});

test('Shared Office delayed save adopts with expired protection only while the original fence remains',{timeout:120000},async t=>{
 const f=await fixture(t);await f.admin.query("UPDATE document.asset_bindings SET edit_lease_expires_at=clock_timestamp()-interval '1 second',revision=revision+1 WHERE edit_owner_session_id=$1",[f.edit.sessionId]);
 const e=f.wire.event(f.remote.sessionId,2,officeBytes('delayed')),ack=await f.deliver(e);assert.equal((await f.docs.meta(f.scope,f.file,f.ctx)).currentFileVersionId,ack.version);
});

test('Shared Office concurrent duplicate deliveries retain one operation and one adopted version',{timeout:120000},async t=>{
 const f=await fixture(t),e=f.wire.event(f.remote.sessionId,2,officeBytes('concurrent')),results=await Promise.allSettled([f.deliver(e),f.deliver(e)]);assert(results.some(r=>r.status==='fulfilled'));
 const ack=await f.deliver(e);assert.equal(ack.saved,true);const operations=(await f.workspace.read(f.scope,f.edit.sessionId)).operations;assert.equal(operations.length,1);assert.equal(operations[0].status,'succeeded');assert.equal((await f.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[ack.version])).rows[0].n,1);assert.equal((await f.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[f.edit.sessionId])).rows[0].n,1);
});

test('Shared Office external originals stay readonly and sessions remain actor isolated',{timeout:120000},async t=>{
 const f=await fixture(t),value=await f.setup();value.files=[await f.upload(officeBytes('external'),'Tender-original.docx','main')];const p=await f.start(value),file=value.files[0].fileVersionId,ctx={projectId:p.projectId,versionId:p.versionId};
 const session=await f.workspace.create(f.scope,'credential',file,ctx,'view',randomUUID()),remote=[...f.wire.sessions.values()].find(r=>r.resourceId==='jadera-'+session.sessionId),token=new URL(remote.saveCallbackUrl).pathname.split('/').at(-1);
 assert.equal(session.editorConfig.document.permissions.edit,false);await assert.rejects(f.workspace.create(f.scope,'credential',file,ctx,'edit',randomUUID()),{code:'DOCUMENT_READ_ONLY'});
 await assert.rejects(f.workspace.read(await f.other(),session.sessionId),{code:'FILE_NOT_FOUND'});const proof=f.wire.signed(f.wire.event(remote.sessionId,2));await assert.rejects(f.workspace.receive(token,proof.raw,proof.headers),{code:'DOCUMENT_READ_ONLY'});assert.equal(f.wire.counts.download,0);
});

test('Shared Office readonly member can persist private viewing configuration without business write rights',{timeout:120000},async t=>{
 const f=await fixture(t),readonly=await scope(f.binding,{allowedActions:['project.read','file.read','document.view']});
 const view=await f.workspace.create(readonly,'credential',f.file,f.ctx,'view',randomUUID());assert.equal(view.phase,'active');assert.equal(view.mode,'view');assert.equal(view.editorConfig.document.permissions.edit,false);
 await assert.rejects(f.workspace.create(readonly,'credential',f.file,f.ctx,'edit',randomUUID()),{code:'FORBIDDEN'});assert(!readonly.allowedActions.includes('file.write'));
});

test('Shared Office recovers the same signed save after five actual process kills',{timeout:240000},async t=>{
 for(const barrier of ['candidate_downloaded','candidate_uploaded','candidate_confirmed','adoption_committing','adoption_committed'])await t.test(barrier,async t=>{
  const f=await fixture(t),e=f.wire.event(f.remote.sessionId,2,officeBytes(barrier)),proof=f.wire.signed(e),child=fork(new URL('./shared-office-process.mjs',import.meta.url),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]}),exited=once(child,'exit');
  let timer;try{const message=new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('Shared Office boundary timeout: '+barrier)),25000);child.once('message',resolve);});child.send({url:f.serviceUrl,oss:f.oss.origin,office:f.wire.origin,key:f.masterKey,token:f.token,raw:proof.raw.toString('base64'),headers:proof.headers,barrier});const m=await message;assert.equal(m.kind,'barrier',JSON.stringify(m));assert.equal(m.phase,barrier);}finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await exited;}
  const downloads=f.wire.counts.download;if(['candidate_confirmed','adoption_committing','adoption_committed'].includes(barrier))f.wire.outputs.delete(new URL(e.saveUrl).pathname);
  let ack;const end=Date.now()+15000;while(Date.now()<end){try{ack=await f.deliver(e,f.compose());break;}catch(error){if(!['CAPABILITY_OUTCOME_UNKNOWN','CAPABILITY_RETRY_LATER'].includes(error.code))throw error;await new Promise(r=>setTimeout(r,100));}}
  assert.equal(ack?.saved,true);assert.equal((await f.workspace.read(f.scope,f.edit.sessionId)).operations.length,1);assert.equal((await f.admin.query('SELECT count(*)::int n FROM document.asset_versions WHERE file_version_id=$1',[ack.version])).rows[0].n,1);assert.equal((await f.admin.query('SELECT count(*)::int n FROM document.save_receipts WHERE office_session_id=$1',[f.edit.sessionId])).rows[0].n,1);
  assert.equal((await f.admin.query('SELECT r.observed_state FROM execution.runs r JOIN document.document_operations o ON o.run_id=r.id WHERE o.office_session_id=$1',[f.edit.sessionId])).rows[0].observed_state,'succeeded','durable save must also settle the original R2 run');
  assert.equal(createHash('sha256').update((await f.docs.content(f.scope,ack.version,f.ctx)).bytes).digest('hex'),createHash('sha256').update(officeBytes(barrier)).digest('hex'));if(['candidate_confirmed','adoption_committing','adoption_committed'].includes(barrier))assert.equal(f.wire.counts.download,downloads);
 });
});
