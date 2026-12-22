import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID,createHash} from 'node:crypto';
import {startTestCluster,createTestDatabase,dropTestDatabase} from './pg-cluster.mjs';
import {r31Environment,cmd} from './r31-fixtures.mjs';
import {writingFixture} from './r34-fixtures.mjs';
import {seedAll,A,scope,scoped,sqlScope} from './database-fixtures.mjs';
import {readDdlPlan,readModel,repositoryRoot} from '../scripts/data-model.mjs';
import {inspectDatabase} from '../scripts/check-database.mjs';
import {createChapterResourceService} from '../dist/proposals/chapter-resources.js';
import {bytesContent} from '../dist/objects/integrity.js';
import {createProjectRepository} from '../dist/persistence/projects.js';
import {METHOD} from '../dist/tender/rules.js';
import {inspectContentLinks} from '../scripts/check-content-links.mjs';
const oldModel=()=>readModel(repositoryRoot+'/docs/30-design/assets/migration-physical-model-2026-12-13.json');
async function clone(client,table,row,patch={}){const value={...row,...patch,id:patch.id??randomUUID()};for(const k of Object.keys(value))if(k.endsWith('_no'))delete value[k];const keys=Object.keys(value);return (await client.query('INSERT INTO '+table+'('+keys.join(',')+') VALUES('+keys.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING *',keys.map(k=>value[k]))).rows[0];}
async function otherVersion(client,rows){const version=await clone(client,'proposal.compilation_versions',rows.get('proposal.compilation_versions'),{current_basis_revision_id:null,current_outline_revision_id:null,current_configuration_revision_id:null,display_version_no:null});const chapter=await clone(client,'proposal.chapters',rows.get('proposal.chapters'),{compilation_version_id:version.id,current_revision_id:null}),basis=await clone(client,'proposal.basis_revisions',rows.get('proposal.basis_revisions'),{compilation_version_id:version.id}),outline=await clone(client,'proposal.outline_revisions',rows.get('proposal.outline_revisions'),{compilation_version_id:version.id,basis_revision_id:basis.id}),node=await clone(client,'proposal.outline_nodes',rows.get('proposal.outline_nodes'),{compilation_version_id:version.id,outline_revision_id:outline.id,parent_node_id:null});return {version,chapter,outline,node};}
const badVersionCandidate=async(client,rows)=>{const x=await otherVersion(client,rows);await clone(client,'proposal.writing_candidates',rows.get('proposal.writing_candidates'),{compilation_version_id:x.version.id,chapter_id:x.chapter.id,base_revision_id:null,outline_revision_id:x.outline.id,outline_node_id:x.node.id});await client.query('SET CONSTRAINTS ALL IMMEDIATE');};
const badChapterAdoption=async(client,rows)=>{const other=await clone(client,'proposal.chapters',rows.get('proposal.chapters'),{current_revision_id:null}),candidate=await clone(client,'proposal.writing_candidates',rows.get('proposal.writing_candidates'),{chapter_id:other.id,base_revision_id:null});await clone(client,'proposal.writing_adoptions',rows.get('proposal.writing_adoptions'),{candidate_id:candidate.id});await client.query('SET CONSTRAINTS ALL IMMEDIATE');};
async function crossedArtifact(client,rows,table){
 const x=await otherVersion(client,rows),patch={compilation_version_id:x.version.id},artifact=rows.get('execution.artifacts').id;
 if(table==='chapter_revisions')Object.assign(patch,{chapter_id:x.chapter.id,outline_revision_id:x.outline.id,outline_node_id:x.node.id,artifact_id:artifact});
 else{
  const review=await clone(client,'proposal.review_runs',rows.get('proposal.review_runs'),patch);
  if(table==='writing_reviews')Object.assign(patch,{review_run_id:review.id,candidate_id:null,artifact_id:artifact});
  else if(table==='findings')Object.assign(patch,{review_run_id:review.id,evidence_artifact_id:artifact});
  else{const finding=await clone(client,'proposal.findings',rows.get('proposal.findings'),{...patch,review_run_id:review.id,evidence_artifact_id:null});Object.assign(patch,{finding_id:finding.id,evidence_artifact_id:artifact});}
 }
 await clone(client,'proposal.'+table,rows.get('proposal.'+table),patch);await client.query('SET CONSTRAINTS ALL IMMEDIATE');
}
async function rollbackProbe(client,work){await client.query('BEGIN');try{await work();}finally{await client.query('ROLLBACK');}}
async function deferredArtifact(client,rows,valid){
 const x=await otherVersion(client,rows),runId=randomUUID(),planId=randomUUID(),stepId=randomUUID();
 await clone(client,'execution.artifacts',rows.get('execution.artifacts'),{run_id:runId,step_id:stepId,compilation_version_id:valid?x.version.id:rows.get('proposal.compilation_versions').id});
 const goal=await clone(client,'execution.goals',rows.get('execution.goals'),{compilation_version_id:x.version.id});
 await clone(client,'execution.runs',rows.get('execution.runs'),{id:runId,goal_id:goal.id,current_plan_revision_id:null});
 await clone(client,'execution.plan_revisions',rows.get('execution.plan_revisions'),{id:planId,run_id:runId});
 await clone(client,'execution.steps',rows.get('execution.steps'),{id:stepId,run_id:runId,plan_revision_id:planId,current_attempt_id:null});
 await client.query('SET CONSTRAINTS ALL IMMEDIATE');
}
async function crossedDeliveryInput(client,rows){const input=await clone(client,'execution.input_manifests',rows.get('execution.input_manifests'));await clone(client,'document.delivery_manifests',rows.get('document.delivery_manifests'),{input_manifest_id:input.id});await client.query('SET CONSTRAINTS ALL IMMEDIATE');}
async function crossedApprovalHash(client,rows,hash='b'.repeat(64)){await clone(client,'document.formal_approvals',rows.get('document.formal_approvals'),{manifest_hash:hash});await client.query('SET CONSTRAINTS ALL IMMEDIATE');}

test('0017 upgrades actual historical content without changing bytes and rejects crossed lineage',{timeout:180000},async t=>{
 const cluster=await startTestCluster(),name='jadera_r12_test_foundation_'+randomUUID().replaceAll('-','').slice(0,10),url=await createTestDatabase(cluster.adminUrl,name),client=new pg.Client({connectionString:url});await client.connect();t.after(async()=>{await client.end();await dropTestDatabase(cluster.adminUrl,name);await cluster.close();});
 const plan=readDdlPlan(),increment=plan.at(-1);assert.match(increment.name,/0017_/);for(const d of plan.slice(0,-1))await client.query(d.sql);
 const fixture=await seedAll(client,oldModel(),A),snap=async()=>{const result={};for(const table of oldModel().tables){const name=table.schema+'.'+table.name;result[name]=(await client.query('SELECT to_jsonb(t) AS row FROM '+name+' t ORDER BY id')).rows.map(r=>{const value=r.row;if(name==='proposal.projects')for(const k of ['created_by_kind','created_by_ref','owner_ref','access_level'])delete value[k];if(name==='execution.artifacts')delete value.compilation_version_id;return value;});}return result;};
 // Prove the old DB really accepted each invalid link before adding a guard.
 const probes=[['candidate',()=>badVersionCandidate(client,fixture.rows)],['adoption',()=>badChapterAdoption(client,fixture.rows)],...['chapter_revisions','writing_reviews','findings','writing_dispositions'].map(table=>[table,()=>crossedArtifact(client,fixture.rows,table)]),['delivery input',()=>crossedDeliveryInput(client,fixture.rows)],['approval hash',()=>crossedApprovalHash(client,fixture.rows)]];
 for(const [label,probe]of probes)await t.test('old catalog accepts crossed '+label,()=>rollbackProbe(client,async()=>{await probe();assert.equal((await inspectContentLinks(client)).healthy,false,label+' must be visible to the preflight');}));
 await t.test('read-only preflight identifies old invalid links without rewriting them',()=>rollbackProbe(client,async()=>{
  await crossedDeliveryInput(client,fixture.rows);await crossedApprovalHash(client,fixture.rows);
  const audit=await inspectContentLinks(client);assert.equal(audit.healthy,false);assert(audit.findings.some(f=>f.check_key==='delivery_input'&&f.count==='1'));assert(audit.findings.some(f=>f.check_key==='approval_manifest_hash'&&f.count==='1'));
  assert.deepEqual(await inspectContentLinks(client),audit);
  for(let n=0;n<21;n++)await crossedApprovalHash(client,fixture.rows,(n+1).toString(16).padStart(64,'0'));
  const many=(await inspectContentLinks(client)).findings.find(f=>f.check_key==='approval_manifest_hash');assert.equal(many.count,'22');assert.equal(many.ids.length,20);
 }));
 const before=await snap();await client.query(increment.sql);await client.query(increment.sql);assert.deepEqual(await snap(),before,'existing fields and paid/content hashes retain exact values');
 const catalog=await inspectDatabase(client);assert.equal(catalog.tables,80);assert.equal(catalog.columns,1250);
 assert.equal((await inspectContentLinks(client)).healthy,true);
 const legacy=(await client.query('SELECT created_by_kind,created_by_ref,owner_ref,access_level FROM proposal.projects WHERE id=$1',[fixture.project])).rows[0];assert.deepEqual(legacy,{created_by_kind:null,created_by_ref:null,owner_ref:null,access_level:'workspace_inherit'});
 assert.equal((await client.query('SELECT count(*)::int n FROM execution.artifacts a JOIN execution.runs r ON r.id=a.run_id JOIN execution.goals g ON g.id=r.goal_id WHERE a.compilation_version_id<>g.compilation_version_id')).rows[0].n,0);
 for(const [label,probe]of probes)await t.test('0017 rejects crossed '+label,()=>assert.rejects(rollbackProbe(client,probe),e=>e.code==='23503'));
 const artifact=(await client.query('SELECT * FROM execution.artifacts WHERE id=$1',[fixture.ids.get('execution.artifacts')])).rows[0];
 await assert.rejects(scoped(client,A,()=>clone(client,'execution.artifacts',artifact,{compilation_version_id:randomUUID()})),e=>e.code==='23514');
 const valid=await scoped(client,A,()=>clone(client,'execution.artifacts',artifact,{compilation_version_id:null}));assert.equal(valid.compilation_version_id,artifact.compilation_version_id);
 await t.test('BEFORE binding alone cannot protect a deferred parent insertion',()=>rollbackProbe(client,async()=>{await client.query('ALTER TABLE execution.artifacts DISABLE TRIGGER verify_artifact_version');await deferredArtifact(client,fixture.rows,false);}));
 await t.test('commit-time verification rejects crossed deferred parents',()=>assert.rejects(rollbackProbe(client,()=>deferredArtifact(client,fixture.rows,false)),e=>e.code==='23514'));
 await t.test('valid deferred parent insertion remains supported',()=>rollbackProbe(client,()=>deferredArtifact(client,fixture.rows,true)));
});

test('0017 refuses invalid historical lineage and rolls back every structural change',{timeout:90000},async t=>{
 const cluster=await startTestCluster(),name='jadera_r12_test_foundation_rollback_'+randomUUID().replaceAll('-','').slice(0,8),url=await createTestDatabase(cluster.adminUrl,name),client=new pg.Client({connectionString:url});await client.connect();t.after(async()=>{await client.end();await dropTestDatabase(cluster.adminUrl,name);await cluster.close();});
 const plan=readDdlPlan();for(const d of plan.slice(0,-1))await client.query(d.sql);const fixture=await seedAll(client,oldModel(),A);
 await scoped(client,A,()=>badVersionCandidate(client,fixture.rows));
 await assert.rejects(client.query(plan.at(-1).sql),e=>e.code==='23503');await client.query('ROLLBACK');
 assert.equal((await client.query("SELECT to_regclass('proposal.chapter_resources') AS name")).rows[0].name,null);
 assert.equal((await client.query("SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='execution' AND table_name='artifacts' AND column_name='compilation_version_id'")).rows[0].n,0);
 assert.equal((await client.query("SELECT tgenabled FROM pg_trigger WHERE tgrelid='execution.artifacts'::regclass AND tgname='protect_row'")).rows[0].tgenabled,'O');
 await inspectDatabase(client,oldModel());
});

test('Project creator and ownership metadata come from verified identity, independent of responsible owner',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await env.fixture(),value=await f.setup();value.project.ownerId='usr_other';const made=await f.start(value),view=await f.service.overview(f.scope,made.projectId);
 assert.equal(view.project.created_by_kind,'user');assert.equal(view.project.created_by_ref,'usr_fixture');assert.equal(view.project.owner_ref,'usr_fixture');assert.equal(view.project.configuration.ownerId,'usr_other');assert.equal(view.project.access_level,'workspace_inherit');
 const key=randomUUID(),saved=await f.service.saveDraft(f.scope,await f.setup(),'0',key);for(const field of ['created_by_ref','owner_ref','access_level'])await assert.rejects(f.service.create(f.scope,cmd({configuration:(await f.service.draft(f.scope,key)).value,draftKey:key,[field]:'forged'},saved.revision)),{code:'CONTRACT_INVALID'});
 await assert.rejects(scoped(env.admin,f.binding,()=>env.admin.query("UPDATE proposal.projects SET created_by_ref='forged',revision=revision+1 WHERE id=$1",[made.projectId])),e=>e.code==='42501');
 await assert.rejects(scoped(env.admin,f.binding,()=>env.admin.query("INSERT INTO proposal.projects(tenant_id,workspace_id,product_id,name,status,access_level) VALUES($1,$2,$3,'not enabled','draft','private')",[f.binding.tenantId,f.binding.workspaceId,f.binding.productId])),e=>e.code==='23514');
 const wrong=await scope({...f.binding,tenantId:randomUUID()},{allowedActions:f.scope.allowedActions});await assert.rejects(f.service.overview(wrong,made.projectId));
 for(const delegated of [true,false]){
  const identity=await scope(f.binding,{actor:{kind:'service',id:'worker_fixture'},mode:'service',...(delegated?{requestedBy:{kind:'user',id:'usr_fixture'}}:{}),allowedActions:f.scope.allowedActions});
  const config=await f.setup();config.files=[await f.upload('synthetic original','service-original.md','main',identity)];const key=randomUUID(),draft=await f.service.saveDraft(identity,config,'0',key),result=await f.service.create(identity,cmd({configuration:config,draftKey:key},draft.revision)),project=(await f.service.overview(identity,result.projectId)).project;
  assert.equal(project.created_by_kind,'service');assert.equal(project.created_by_ref,'worker_fixture');assert.equal(project.owner_ref,delegated?'usr_fixture':null);
 }
 const primitive=await createProjectRepository(f.persistence).create(f.scope,'foundation primitive');
 const attribution=(await env.admin.query('SELECT created_by_ref,owner_ref FROM proposal.projects WHERE id=$1',[primitive.id])).rows[0];assert.deepEqual(attribution,{created_by_ref:'usr_fixture',owner_ref:'usr_fixture'});
 const reader=new pg.Client({connectionString:env.serviceUrl});await reader.connect();try{
  await assert.rejects(inspectContentLinks(reader),/explicit complete service Scope/);
  const audit=await scoped(reader,f.binding,()=>inspectContentLinks(reader));assert.equal(audit.scope,'current_scope');assert.equal(audit.healthy,true);
 }finally{await reader.end();}
});

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=','base64');

test('Current outline pointers clear together while historical plans remain intact',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 for(const change of ['requirement','analysis reset'])await t.test(change,async()=>{
  const f=await writingFixture(env,{chapters:1}),prior=await f.tender.read(f.projectId,f.versionId),old=prior.workflow.outline_revision_id;
  assert(old);assert.equal(prior.version.current_outline_revision_id,old);
  const history=async()=>JSON.parse(JSON.stringify((await env.admin.query('SELECT o.*, (SELECT jsonb_agg(to_jsonb(n) ORDER BY n.id) FROM proposal.outline_nodes n WHERE n.outline_revision_id=o.id) AS nodes FROM proposal.outline_revisions o WHERE o.id=$1',[old])).rows[0]));
  const before=await history();
  if(change==='requirement')await f.tender.service.editRequirement(f.scope,f.projectId,f.versionId,cmd({requirementId:prior.requirements[0].requirement_id,text:'Submit a verified implementation plan',disposition:'included'},prior.workflow.rev));
  else{
   const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:{...f.value.version,scopeMode:'lots',lot:'1'}});
   await f.service.commit(f.scope,cmd({preview}));
   const stale=await inspectContentLinks(env.admin);assert.equal(stale.healthy,true);assert(stale.findings.some(item=>item.check_key==='tender_basis_stale'&&item.severity==='warning'));
   await f.tender.service.prepare(f.scope,f.projectId,f.versionId,{method:METHOD,autoConfirm:true,autoPlan:true},prior.workflow.rev);
  }
  const current=await f.tender.read(f.projectId,f.versionId);assert.equal(current.workflow.outline_revision_id,null);assert.equal(current.version.current_outline_revision_id,null);assert.deepEqual(await history(),before);
  assert(current.history.outlines.some(o=>o.id===old));assert.equal(current.nodes.length,0);
  if(change==='requirement')await rollbackProbe(env.admin,async()=>{
   await env.admin.query('UPDATE proposal.compilation_versions SET current_outline_revision_id=$1,revision=revision+1 WHERE id=$2',[old,f.versionId]);
   const audit=await inspectContentLinks(env.admin);assert(audit.findings.some(item=>item.check_key==='outline_head'&&item.ids.includes(f.versionId)));
   await env.admin.query('SET LOCAL ROLE jadera_svc');await sqlScope(env.admin,f.binding);
   assert.equal((await inspectContentLinks(env.admin)).healthy,false);
   await sqlScope(env.admin,{...f.binding,tenantId:randomUUID()});const isolated=await inspectContentLinks(env.admin);assert.equal(isolated.scope,'current_scope');assert.deepEqual(isolated.findings,[]);
  });
  await env.closeFixtures();
 });
});
async function image(f,bytes=png,name='architecture.png'){const id=randomUUID(),sha256=createHash('sha256').update(bytes).digest('hex');await f.files.prepare(f.scope,{id,name,mime:'image/png',size:bytes.length,sha256,purpose:'asset',origin:'internal'});await f.files.upload(f.scope,id,bytesContent(bytes));await f.files.confirm(f.scope,id);return {fileVersionId:id,purpose:'asset',issuer:'',sourceRef:'',publishedAt:'',displayName:name};}
async function attach(f,files){const v=await f.service.overview(f.scope,f.projectId),version=v.versions.find(v=>v.id===f.versionId);const preview=await f.service.preview(f.scope,{kind:'version',projectId:f.projectId,versionId:f.versionId,value:version.configuration.version,files:[...version.configuration.files,...files]});await f.service.commit(f.scope,cmd({preview}));}

test('Revision-scoped image preparation, table history and large body storage remain isolated',{timeout:180000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await writingFixture(env,{chapters:2}),picture=await image(f),fake=await image(f,Buffer.from('not an image'),'fake.png');await attach(f,[picture,fake]);await f.prepare();let view=await f.finish();assert.equal(view.execution.state,'succeeded');const chapter=view.chapters[0],service=createChapterResourceService(f.persistence,f.files),payload={chapterRevisionId:chapter.current_revision_id,fileVersionId:picture.fileVersionId,resourceKey:'architecture',caption:'\u5b9e\u65bd\u67b6\u6784',altText:'\u8bf4\u660e\u7cfb\u7edf\u7ec4\u6210\u4e0e\u5173\u7cfb'},command=cmd(payload,chapter.rev);
 const registered=await service.prepare(f.scope,f.projectId,f.versionId,command);assert.deepEqual(await service.prepare(f.scope,f.projectId,f.versionId,command),registered);assert.equal(registered.usage,'prepared');const stored=await service.read(f.scope,f.projectId,f.versionId,chapter.current_revision_id);assert.equal(stored.length,1);assert.equal(stored[0].caption,payload.caption);assert.equal(stored[0].file_version_id,picture.fileVersionId);
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,{...command,payload:{...payload,caption:'changed replay'}}),{code:'REVISION_CONFLICT'});
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,resourceKey:'bad',fileVersionId:fake.fileVersionId},chapter.rev)),{code:'DOCUMENT_FORMAT_INVALID'});
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,chapterRevisionId:view.chapters[1].current_revision_id},'99999')),{code:'REVISION_CONFLICT'});
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,caption:'different'},chapter.rev)),{code:'REVISION_CONFLICT'});
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd(payload,'99999')),{code:'REVISION_CONFLICT'});
 for(const field of ['tenantId','workspaceId','productId']){const other=await scope({...f.binding,[field]:randomUUID()},{allowedActions:f.scope.allowedActions});await assert.rejects(service.read(other,f.projectId,f.versionId,chapter.current_revision_id));await assert.rejects(service.prepare(other,f.projectId,f.versionId,cmd(payload,chapter.rev)));}
 const other=await env.fixture(),otherSource=await other.setup(),otherPicture=await image(other);otherSource.files.push(otherPicture);await other.start(otherSource);await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,fileVersionId:otherPicture.fileVersionId},chapter.rev)),{code:'FILE_NOT_FOUND'});
 const sister=await f.setup(),sisterPicture=await image(f);sister.files.push(sisterPicture);await f.start(sister);
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,fileVersionId:sisterPicture.fileVersionId},chapter.rev)),{code:'FILE_NOT_FOUND'});
 const nextVersionPicture=await image(f),current=await f.service.overview(f.scope,f.projectId),configuration=structuredClone(f.value);configuration.version.label='Second target';configuration.files.push(nextVersionPicture);
 await f.service.newVersion(f.scope,cmd({projectId:f.projectId,configuration},current.project.rev));
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,resourceKey:'other-version',fileVersionId:nextVersionPicture.fileVersionId},chapter.rev)),{code:'FILE_NOT_FOUND'});
 const resource=(await env.admin.query('SELECT * FROM proposal.chapter_resources WHERE id=$1',[registered.resourceId])).rows[0];
 await assert.rejects(scoped(env.admin,f.binding,()=>clone(env.admin,'proposal.chapter_resources',resource,{chapter_id:view.chapters[1].id})),e=>e.code==='23503');
 const viewer=await scope(f.binding,{allowedActions:['project.read','file.read','document.view']});assert.equal((await service.read(viewer,f.projectId,f.versionId,chapter.current_revision_id)).length,1);await assert.rejects(service.prepare(viewer,f.projectId,f.versionId,command),{code:'FORBIDDEN'});
 // Body remains structured and separate from prepared media. This is data-layer
 // acceptance; no image block or silent export omission is introduced.
 const unit=view.units.find(u=>u.chapterId===chapter.id),base={claim:'proposal',requirements:unit.requirements.map(r=>r.id),evidence:[]},table={id:'schedule',kind:'table',...base,columns:['\u9636\u6bb5','\u9a8c\u6536\u5185\u5bb9'],rows:[['\u51c6\u5907','\u6838\u5bf9\u8f93\u5165\u6750\u6599'],['\u5b9e\u65bd','\u9010\u9879\u9a8c\u8bc1\u7ed3\u679c']]},content={schemaVersion:1,blocks:[...Array.from({length:10},(_,i)=>({id:'paragraph'+i,kind:'paragraph',...base,text:'\u8bf4\u660e\u5b9e\u65bd\u8fc7\u7a0b\u4e0e\u68c0\u67e5\u8bb0\u5f55\u3002'.repeat(130)})),table]};
 await f.workflow.service.save(f.scope,f.projectId,f.versionId,cmd({chapterId:chapter.id,content},chapter.rev));view=await f.read();const next=view.chapters.find(c=>c.id===chapter.id);assert.deepEqual(JSON.parse(JSON.stringify(next.content)),content);assert.notEqual(next.current_revision_id,chapter.current_revision_id);const history=await f.workflow.service.history(f.scope,f.projectId,f.versionId,chapter.id);assert(history.some(h=>h.id===chapter.current_revision_id));assert.equal((await service.read(f.scope,f.projectId,f.versionId,chapter.current_revision_id)).length,1);assert.equal((await service.read(f.scope,f.projectId,f.versionId,next.current_revision_id)).length,0);
 const artifact=(await env.admin.query('SELECT a.inline_result,a.file_version_id,a.compilation_version_id FROM proposal.chapter_revisions r JOIN execution.artifacts a ON a.id=r.artifact_id WHERE r.id=$1',[next.current_revision_id])).rows[0];assert.equal(artifact.inline_result,null);assert(artifact.file_version_id);assert.equal(artifact.compilation_version_id,f.versionId);
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,resourceKey:'stale'},chapter.rev)),{code:'REVISION_CONFLICT'});
 await scoped(env.admin,f.binding,()=>env.admin.query("UPDATE proposal.projects SET status='archived',revision=revision+1 WHERE id=$1",[f.projectId]));
 await assert.rejects(service.prepare(f.scope,f.projectId,f.versionId,cmd({...payload,chapterRevisionId:next.current_revision_id,resourceKey:'archived'},next.rev)),{code:'PROJECT_READ_ONLY'});
 assert.equal((await service.read(f.scope,f.projectId,f.versionId,chapter.current_revision_id)).length,1);
});
