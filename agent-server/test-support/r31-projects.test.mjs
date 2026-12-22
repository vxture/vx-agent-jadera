import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {r31Environment,cmd,actions} from './r31-fixtures.mjs';
import {scope,scoped,args,seedAll} from './database-fixtures.mjs';
import {configuration,emptySetup} from '../dist/proposals/contracts.js';
import {confirmRequirements,assertProposalInput} from '../dist/proposals/service.js';
import {createExecutionRepository} from '../dist/execution/repository.js';
import {createExecutionWorker} from '../dist/execution/worker.js';
import {command as executionCommand,registry,provider,settings} from './r21-fixtures.mjs';
import {readModel,readDdlPlan,repositoryRoot} from '../scripts/data-model.mjs';
import {inspectDatabase} from '../scripts/check-database.mjs';
import {errorEnvelope} from '../dist/errors.js';

test('R3.1 real PostgreSQL domain commands and original FileService',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const cases=[];
 const run=(id,title,fn)=>t.test(id+' '+title,async()=>{await fn();cases.push({id,title});await env.closeFixtures();});
 async function requirements(f,r){
  const view=await f.service.overview(f.scope,r.projectId),v=view.versions.find(v=>v.id===r.versionId),rid=randomUUID(),revid=randomUUID();
  await env.admin.query('BEGIN');try{
   await env.admin.query("INSERT INTO proposal.requirements(id,tenant_id,workspace_id,product_id,project_id,compilation_version_id,status,current_revision_id) VALUES($1,$2,$3,$4,$5,$6,'adopted',$7)",[rid,...args(f.binding),r.projectId,r.versionId,revid]);
   await env.admin.query("INSERT INTO proposal.requirement_revisions(id,tenant_id,workspace_id,product_id,project_id,compilation_version_id,requirement_id,basis_revision_id,text_content,category,response_scope,input_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'grounded fixture','technical','{}',$9)",[revid,...args(f.binding),r.projectId,r.versionId,rid,v.current_basis_revision_id,'a'.repeat(64)]);
   await env.admin.query('COMMIT');return revid;
  }catch(e){await env.admin.query('ROLLBACK');throw e;}
 }
 await run('J31-02','private drafts reject other actors and tenant/workspace/product pool reuse',async()=>{
  const f=await env.fixture(),value=emptySetup();await f.service.saveDraft(f.scope,value,'0');
  for(const s of [await f.other(),await scope({...f.binding,tenantId:randomUUID()},{allowedActions:actions}),await scope({...f.binding,workspaceId:randomUUID()},{allowedActions:actions}),await scope({...f.binding,productId:randomUUID()},{allowedActions:actions})])assert.equal((await f.service.draft(s)).value,null);
  assert.equal((await f.service.draft(f.scope)).revision,'1');
 });
 await run('J31-03','incomplete draft persists without projects or execution',async()=>{
  const f=await env.fixture(),before=(await f.service.list(f.scope)).length;
  const empty=emptySetup();empty.step=3;const d=await f.service.saveDraft(f.scope,empty,'0');assert.equal(d.value.step,3);assert.deepEqual((await f.service.draft(f.scope)).value,d.value);
  assert.equal((await f.service.list(f.scope)).length,before);assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE tenant_id=$1',[f.binding.tenantId])).rows[0].n,0);
 });
 await run('J31-04','concurrent draft CAS allows one save and a submitted draft cannot resurrect',async()=>{
  const f=await env.fixture(),value=await f.setup();const d=await f.service.saveDraft(f.scope,value,'0');
  const writes=await Promise.allSettled([f.service.saveDraft(f.scope,{...value,step:2},d.revision),f.service.saveDraft(f.scope,{...value,step:3},d.revision)]);assert.equal(writes.filter(x=>x.status==='fulfilled').length,1);
  const current=await f.service.draft(f.scope);await f.service.create(f.scope,cmd({configuration:current.value},current.revision));
  await assert.rejects(f.service.saveDraft(f.scope,value,String(Number(current.revision)+1)));assert.equal((await f.service.draft(f.scope)).status,'submitted');
 });
 await run('J31-05','unconfirmed and another private uploader cannot bind originals',async()=>{
  const f=await env.fixture(),value=await f.setup(),other=await f.other(),file=await f.upload('private','private.md','main',other);
  await assert.rejects(f.service.saveDraft(f.scope,{...value,files:[file]},'0'),e=>e.code==='FILE_NOT_FOUND');
  await assert.rejects(f.service.saveDraft(f.scope,{...value,files:[{...file,fileVersionId:randomUUID()}]},'0'));assert.equal((await f.service.draft(f.scope)).value,null);
 });
 await run('J31-06','project first version settings main and basis commit atomically',async()=>{
  const f=await env.fixture(),r=await f.start(),view=await f.service.overview(f.scope,r.projectId);
  assert.equal(view.project.name,r.value.project.name);assert.equal(view.versions.length,1);assert.equal(view.versions[0].display_version_no,'1');assert.equal(view.sources.length,1);assert.equal(view.adopted[r.versionId].length,1);
  assert.equal(view.versions[0].project_snapshot.name,r.value.project.name);assert.equal((await f.service.list(f.scope)).length,1);
 });
 await run('J31-07','independent processes and lost-response retry share one creation receipt',async()=>{
  const f=await env.fixture(),value=await f.setup(),d=await f.service.saveDraft(f.scope,value,'0'),c=cmd({configuration:value},d.revision);
  const launch=()=>{
   const child=fork(new URL('./r31-command-process.mjs',import.meta.url),[],{stdio:['ignore','ignore','ignore','ipc'],windowsHide:true,execArgv:[]});
   const result=once(child,'message');child.send({kind:'execute',url:f.serviceUrl,binding:f.binding,operation:'create',command:c});return result.then(([m])=>{if(m.kind!=='result')throw Error(m.code);return m.value;});
  };
  const [a,b]=await Promise.all([launch(),launch()]);assert.deepEqual(a,b);const replay=await f.service.create(f.scope,c);assert.equal(replay.projectId,a.projectId);assert.equal(replay.versionId,a.versionId);assert.equal((await f.service.list(f.scope)).length,1);
 });
 await run('J31-08','changed payload conflicts and mid-transaction failure leaves no half-project',async()=>{
  let fail=true;const f=await env.fixture({boundary:async()=>{if(fail)throw Error('synthetic before commit');}}),value=await f.setup(),d=await f.service.saveDraft(f.scope,value,'0'),c=cmd({configuration:value},d.revision);
  await assert.rejects(f.service.create(f.scope,c));assert.equal((await f.service.list(f.scope)).length,0);assert.equal((await f.service.draft(f.scope)).status,'active');
  fail=false;await f.service.create(f.scope,c);const changed=structuredClone(c);changed.payload.configuration.version.label='changed';await assert.rejects(f.service.create(f.scope,changed),e=>e.code==='REVISION_CONFLICT');
 });
 await run('J31-09','project fields member validity business uniqueness and timezone are enforced',async()=>{
  const f=await env.fixture(),r=await f.start();assert.throws(()=>configuration({...r.value,project:{...r.value.project,deadline:'2026-12-20T10:00',timeZone:'fake'}}));
  const preview=await f.service.preview(f.scope,{kind:'project',projectId:r.projectId,value:{...r.value.project,name:'Updated'}});const c=cmd({preview});await f.service.commit(f.scope,c);assert.deepEqual(await f.service.commit(f.scope,c),await f.service.commit(f.scope,c));
  const v=await f.service.overview(f.scope,r.projectId);assert.equal(v.project.name,'Updated');assert.equal(v.versions[0].project_snapshot.name,r.value.project.name);
  const bad=await f.service.preview(f.scope,{kind:'project',projectId:r.projectId,value:{...r.value.project,ownerId:'unknown'}});await assert.rejects(f.service.commit(f.scope,cmd({preview:bad})),e=>e.code==='FORBIDDEN');
 });
 await run('J31-10','version settings preserve shared project and immutable old snapshots',async()=>{
  const f=await env.fixture(),r=await f.start(),preview=await f.service.preview(f.scope,{kind:'version',projectId:r.projectId,versionId:r.versionId,value:{...r.value.version,label:'Other',bidder:'Example company'}});
  await f.service.commit(f.scope,cmd({preview}));const v=await f.service.overview(f.scope,r.projectId);assert.equal(v.project.name,r.value.project.name);assert.equal(v.versions[0].name,'Other');
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM proposal.version_configuration_revisions WHERE project_id=$1',[r.projectId])).rows[0].n,2);
 });
 await run('J31-11','new versions have project-local numbers and no execution inheritance',async()=>{
  const f=await env.fixture(),r=await f.start(),view=await f.service.overview(f.scope,r.projectId);const c=cmd({projectId:r.projectId,configuration:r.value},view.project.rev);
  const second=await f.service.newVersion(f.scope,c);assert.deepEqual(await f.service.newVersion(f.scope,c),second);const after=await f.service.overview(f.scope,r.projectId);
  assert.deepEqual(after.versions.map(v=>v.display_version_no),['1','2']);assert(after.versions.every(v=>v.status==='draft'));assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE project_id=$1',[r.projectId])).rows[0].n,0);
  const commands=[cmd({projectId:r.projectId,configuration:{...r.value,version:{...r.value.version,label:'Parallel A'}}},after.project.rev),cmd({projectId:r.projectId,configuration:{...r.value,version:{...r.value.version,label:'Parallel B'}}},after.project.rev)];
  const race=await Promise.allSettled(commands.map(c=>f.service.newVersion(f.scope,c)));assert.equal(race.filter(x=>x.status==='fulfilled').length,1);const lost=race.findIndex(x=>x.status==='rejected');assert.equal(race[lost].reason.code,'REVISION_CONFLICT');
  const refreshed=await f.service.overview(f.scope,r.projectId);await f.service.newVersion(f.scope,{...commands[lost],expectedRevision:refreshed.project.rev});const final=await f.service.overview(f.scope,r.projectId);assert.deepEqual(final.versions.map(v=>v.display_version_no),['1','2','3','4']);
 });
 await run('J31-12','new versions cannot select another main original or cross-project evidence',async()=>{
  const f=await env.fixture(),r=await f.start(),value=structuredClone(r.value);value.files=[await f.upload('other main')];const v=await f.service.overview(f.scope,r.projectId);
  await assert.rejects(f.service.newVersion(f.scope,cmd({projectId:r.projectId,configuration:value},v.project.rev)),e=>e.code==='SOURCE_LOCKED');
  const elsewhereValue=await f.setup();elsewhereValue.files.push(await f.upload('private other project','other.md','asset'));const elsewhere=await f.start(elsewhereValue);
  const foreign={...r.value,files:[...r.value.files,elsewhere.value.files[1]]};
  await assert.rejects(f.service.newVersion(f.scope,cmd({projectId:r.projectId,configuration:foreign},v.project.rev)),e=>e.code==='FILE_NOT_FOUND');
 });
 await run('J31-13','unlocked main replacement changes all active version bases and preserves old bytes',async()=>{
  const f=await env.fixture(),r=await f.start(),view=await f.service.overview(f.scope,r.projectId);await f.service.newVersion(f.scope,cmd({projectId:r.projectId,configuration:r.value},view.project.rev));
  const next=await f.upload('Corrected tender'),preview=await f.service.preview(f.scope,{kind:'main',projectId:r.projectId,value:next});await f.service.commit(f.scope,cmd({preview}));
  const after=await f.service.overview(f.scope,r.projectId);assert.equal(after.sources.length,2);assert.equal(after.project.basis_locked_at,null);
  for(const v of after.versions)assert(after.adopted[v.id].some(e=>e.source_version_id===after.project.current_main_source_version_id));
  const bytes=await f.service.readFile(f.scope,r.value.files[0].fileVersionId,{projectId:r.projectId});assert.equal(bytes.sha256,createHash('sha256').update('synthetic tender').digest('hex'));
 });
 await run('J31-14','project lock serializes source replacement against first requirements confirmation',async()=>{
  const f=await env.fixture(),r=await f.start(),rid=await requirements(f,r),view=await f.service.overview(f.scope,r.projectId),file=await f.upload('replacement');
  const preview=await f.service.preview(f.scope,{kind:'main',projectId:r.projectId,value:file});
  const processCommand=(operation,extra)=>{
   const child=fork(new URL('./r31-command-process.mjs',import.meta.url),[],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true,execArgv:[]});let ready,notReady,done,failed,finished=false,stderr='';
   const prepared=new Promise((resolve,reject)=>{ready=resolve;notReady=reject;}),result=new Promise((resolve,reject)=>{done=resolve;failed=reject;});
   // A child that exits before the barrier must fail the test, not leave its
   // readiness promise hanging until the entire domain suite times out.
   const failure=e=>{notReady(e);failed(e);};result.catch(()=>{});
   child.stderr.on('data',bytes=>{stderr=(stderr+bytes).slice(-2000);});
   child.on('message',m=>{if(m.kind==='ready')ready();else if(m.kind==='result'){finished=true;done(m.value);}else{finished=true;failure(Error(m.code));}});
   child.on('error',failure);child.on('exit',code=>{if(!finished)failure(Error(operation+' process exited '+code+': '+stderr));});
   t.after(()=>{if(child.exitCode===null)child.kill();});
   child.send({kind:'execute',barrier:true,url:f.serviceUrl,binding:f.binding,operation,...extra});return {prepared,result,go:()=>child.send({kind:'go'})};};
  const a=processCommand('confirm',{args:[r.projectId,r.versionId,view.project.rev,[rid]]}),b=processCommand('commit',{command:cmd({preview})});await Promise.all([a.prepared,b.prepared]);a.go();b.go();
  const settled=await Promise.allSettled([a.result,b.result]);
  assert.equal(settled.filter(x=>x.status==='fulfilled').length,1);
  const after=await f.service.overview(f.scope,r.projectId);if(after.project.basis_locked_at)assert.equal(after.project.current_main_source_version_id,view.project.current_main_source_version_id);else assert.notEqual(after.project.current_main_source_version_id,view.project.current_main_source_version_id);
 });
 await run('J31-15','confirmation locks permanently and empty confirmations have no bypass',async()=>{
  const f=await env.fixture(),r=await f.start(),rid=await requirements(f,r),before=await f.service.overview(f.scope,r.projectId);
  await assert.rejects(confirmRequirements(f.persistence,f.scope,r.projectId,r.versionId,before.project.rev,[]));await confirmRequirements(f.persistence,f.scope,r.projectId,r.versionId,before.project.rev,[rid]);
  await assert.rejects(f.service.preview(f.scope,{kind:'main',projectId:r.projectId,value:await f.upload('no')}),e=>e.code==='SOURCE_LOCKED');
  const client=await import('pg');const c=new client.default.Client({connectionString:f.serviceUrl});await c.connect();try{await assert.rejects(scoped(c,f.scope,()=>c.query('UPDATE proposal.projects SET basis_locked_at=NULL,revision=revision+1 WHERE id=$1',[r.projectId])),e=>e.code==='23514');}finally{await c.end();}
 });
 await run('J31-16','external originals retain immutable bytes name hash and ordinary-role rows',async()=>{
  const f=await env.fixture(),r=await f.start(),file=await f.files.read(f.scope,r.value.files[0].fileVersionId);assert.equal(file.name,'Tender-original.md');
  await assert.rejects(f.files.upload(f.scope,file.versionId,(async function*(){yield Buffer.from('tamper');})()));
  const pg=(await import('pg')).default,c=new pg.Client({connectionString:f.serviceUrl});await c.connect();try{for(const q of ['UPDATE document.file_versions SET display_name=display_name','DELETE FROM proposal.source_versions'])await assert.rejects(scoped(c,f.scope,()=>c.query(q)));}finally{await c.end();}
 });
 await run('J31-17','new attachments do not change adopted basis until explicitly committed',async()=>{
  const f=await env.fixture(),r=await f.start(),before=await f.service.overview(f.scope,r.projectId),attachment=await f.upload('attachment','attachment.md','attachment');
  const s=await f.service.addSource(f.scope,cmd({projectId:r.projectId,source:attachment},before.project.rev));let after=await f.service.overview(f.scope,r.projectId);assert.equal(after.adopted[r.versionId].length,1);
  const p=await f.service.preview(f.scope,{kind:'adoption',projectId:r.projectId,versionId:r.versionId,value:{sourceVersionIds:[s.sourceVersionId]}});await f.service.commit(f.scope,cmd({preview:p}));after=await f.service.overview(f.scope,r.projectId);assert.equal(after.adopted[r.versionId].length,2);
 });
 await run('J31-18','source relationships retain unknown dates and reject invalid cyclic references',async()=>{
  const f=await env.fixture(),r=await f.start(),v=await f.service.overview(f.scope,r.projectId),file=await f.upload('clarification','clarification.md','clarification');
  await f.service.addSource(f.scope,cmd({projectId:r.projectId,source:file,relation:{kind:'amends',targetSourceVersionId:v.project.current_main_source_version_id}},v.project.rev));
  const after=await f.service.overview(f.scope,r.projectId);assert.equal(after.relations.length,1);assert.equal(after.sources.find(s=>s.purpose==='clarification').published_at,null);
  const pg=(await import('pg')).default,c=new pg.Client({connectionString:f.serviceUrl});await c.connect();const rel=after.relations[0];try{await assert.rejects(scoped(c,f.scope,()=>c.query('INSERT INTO proposal.source_relations(tenant_id,workspace_id,product_id,project_id,from_source_version_id,to_source_version_id) VALUES($1,$2,$3,$4,$5,$6)',[...args(f.binding),r.projectId,rel.to_source_version_id,rel.from_source_version_id])),e=>e.code==='23514');}finally{await c.end();}
 });
 await run('J31-19','formal approval tied to a real manifest freezes version configuration and adoption',async()=>{
  const f=await env.fixture(),pg=(await import('pg')).default,c=new pg.Client({connectionString:f.serviceUrl});await c.connect();let seeded;try{seeded=await seedAll(c,readModel(),f.scope);}finally{await c.end();}
  // Complete FK graph includes input manifest, delivery manifest, review and authorization.
  const pid=seeded.project,vid=seeded.version;
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM document.formal_approvals WHERE project_id=$1',[pid])).rows[0].n,1);
  await assert.rejects(f.service.preview(f.scope,{kind:'adoption',projectId:pid,versionId:vid,value:{sourceVersionIds:[]}}),e=>e.code==='PROJECT_READ_ONLY');
  await assert.rejects(f.service.preview(f.scope,{kind:'version',projectId:pid,versionId:vid,value:emptySetup().version}),e=>e.code==='PROJECT_READ_ONLY');
  assert.equal((await env.admin.query('SELECT manifest_hash FROM document.formal_approvals WHERE project_id=$1',[pid])).rows[0].manifest_hash,'a'.repeat(64));
 });
 await run('J31-20','impact preview writes nothing and stale revision vectors cannot commit',async()=>{
  const f=await env.fixture(),r=await f.start(),before=await f.service.overview(f.scope,r.projectId),p=await f.service.preview(f.scope,{kind:'project',projectId:r.projectId,value:{...r.value.project,name:'pending'}});
  assert.equal((await f.service.overview(f.scope,r.projectId)).changes.length,before.changes.length);
  await f.service.addSource(f.scope,cmd({projectId:r.projectId,source:await f.upload('supplement','supplement.md','attachment')},before.project.rev));
  await assert.rejects(f.service.commit(f.scope,cmd({preview:p})),e=>e.code==='REVISION_CONFLICT');
 });
 await run('J31-21','format-only changes preserve basis while selected-version scope changes remain isolated',async()=>{
  const f=await env.fixture(),r=await f.start(),before=await f.service.overview(f.scope,r.projectId);
  const p=await f.service.preview(f.scope,{kind:'version',projectId:r.projectId,versionId:r.versionId,value:{...r.value.version,pageFurniture:{source:'template'}}});assert.equal(p.impact,'format');await f.service.commit(f.scope,cmd({preview:p}));
  assert.equal((await f.service.overview(f.scope,r.projectId)).versions[0].current_basis_revision_id,before.versions[0].current_basis_revision_id);
  const current=await f.service.overview(f.scope,r.projectId),second=await f.service.newVersion(f.scope,cmd({projectId:r.projectId,configuration:r.value},current.project.rev)),two=await f.service.overview(f.scope,r.projectId);
  const next=await f.service.preview(f.scope,{kind:'version',projectId:r.projectId,versionId:r.versionId,value:{...r.value.version,scopeMode:'lots',lot:'第一标包'}});await f.service.commit(f.scope,cmd({preview:next}));
  const changed=await f.service.overview(f.scope,r.projectId);assert.notEqual(changed.versions.find(v=>v.id===r.versionId).current_basis_revision_id,two.versions.find(v=>v.id===r.versionId).current_basis_revision_id);assert.equal(changed.versions.find(v=>v.id===second.versionId).current_basis_revision_id,two.versions.find(v=>v.id===second.versionId).current_basis_revision_id);
 });
 await run('J31-22','actual Worker preserves late result but rejects adoption against changed proposal inputs',async()=>{
  const f=await env.fixture(),r=await f.start(),binding=await f.service.inputBinding(f.scope,r.projectId,r.versionId),repo=createExecutionRepository(f.persistence,registry),p=provider();
  const plan={...f.plan,projectId:r.projectId,versionId:r.versionId,steps:[{...f.plan.steps[0],input:{proposalBinding:binding}}]},started=await repo.control(f.scope,executionCommand('start',plan));
  let changed=false;const worker=createExecutionWorker(f.persistence,p,registry,settings,{validateInput:assertProposalInput,boundary:async phase=>{if(phase==='verified'&&!changed){changed=true;const next=await f.service.preview(f.scope,{kind:'version',projectId:r.projectId,versionId:r.versionId,value:{...r.value.version,lot:'1',scopeMode:'lots'}});await f.service.commit(f.scope,cmd({preview:next}));}}});
  await worker.tick(f.scope,'j31_22');const after=await repo.read(f.scope,started.runId);assert.equal(after.state,'stale');assert.equal(p.counts.execute,1);assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.checkpoints WHERE run_id=$1',[started.runId])).rows[0].n,0);
  assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.artifacts WHERE run_id=$1',[started.runId])).rows[0].n,1);
 });
 await t.test('DOCX template reuses internal asset storage while retaining version-only configuration',async()=>{
  const f=await env.fixture(),value=await f.setup(),template=await f.upload('synthetic docx bytes','template.docx','template');value.files.push(template);value.version.templateFileId=template.fileVersionId;value.version.pageFurniture.source='template';const r=await f.start(value);
  const view=await f.service.overview(f.scope,r.projectId);assert.equal(view.sources.length,1);assert.equal(view.versions[0].configuration.version.templateFileId,template.fileVersionId);assert.equal((await f.service.readFile(f.scope,template.fileVersionId,{projectId:r.projectId})).name,'template.docx');
 });
 await run('J31-24','draft and project file access checks relationships and returns exact original hash',async()=>{
  const f=await env.fixture(),value=await f.setup();await f.service.saveDraft(f.scope,value,'0');await assert.rejects(f.service.readFile(await f.other(),value.files[0].fileVersionId,{draftKey:'creation'}),e=>e.code==='FILE_NOT_FOUND');
  const r=await f.service.create(f.scope,cmd({configuration:value},'1')),file=await f.service.readFile(await f.other(),value.files[0].fileVersionId,{projectId:r.projectId});
  const chunks=[];for await(const c of file.content)chunks.push(c);assert.equal(Buffer.concat(chunks).toString(),'synthetic tender');assert(!JSON.stringify(file).includes('private_locator'));
 });
 await run('J31-28','complete catalog replay plus actor-policy and lock mutations are detected',async()=>{
  const model=readModel(),before=await inspectDatabase(env.admin,model);await env.admin.query(readDdlPlan().at(-1).sql);assert.deepEqual((await inspectDatabase(env.admin,model)).semantics,before.semantics);
  await env.admin.query('BEGIN');try{await env.admin.query('DROP POLICY scope_read ON proposal.setup_drafts');await assert.rejects(inspectDatabase(env.admin,model));}finally{await env.admin.query('ROLLBACK');}
  assert(!JSON.stringify(errorEnvelope(Error('secret fixture'),'test')).includes('secret fixture'));
 });
 const evidence={schema:'jadera-r31-domain-acceptance/1',date:new Date().toISOString(),status:'passed',cases,productionChanges:0,paidCalls:0};
 fs.mkdirSync(path.join(repositoryRoot,'out/r31-evidence'),{recursive:true});fs.writeFileSync(path.join(repositoryRoot,'out/r31-evidence/domain-results.json'),JSON.stringify(evidence,null,2)+'\n');
});
