import test from 'node:test';
import assert from 'node:assert/strict';
import {environment} from './r21-fixtures.mjs';
import {fixture,mapping} from './r4-migration-fixture.mjs';
import {scope} from './database-fixtures.mjs';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createFileService} from '../dist/files/service.js';
import {createMigrationHistory} from '../dist/migration/service.js';
import {startOssFixture} from './oss-fixture.mjs';
import {planMigration,sha} from '../scripts/migration/manifest.mjs';
import {preserveMigration} from '../scripts/migration/preserve.mjs';
import {canonicalPlan,materializeCanonical} from '../scripts/migration/canonical.mjs';
import {canonicalFixture} from './r41-fixture.mjs';
import {createProposalService} from '../dist/proposals/service.js';
import {createDocumentService} from '../dist/documents/service.js';


test('M41 canonical frozen source imports once, exposes bounded readonly history and recovers project commit',{timeout:120000},async t=>{
 const env=await environment(),oss=await startOssFixture();t.after(async()=>{await oss.close();await env.close();});
 const f=await env.fixture({binding:mapping.scope}),operator=await scope(mapping.scope,{actor:{kind:'service',id:'migration_operator'},mode:'service',allowedActions:['migration.write','project.read','file.write','file.read'],expiresAtMs:Date.now()+600000});
 const diagnostics=[],persistence=createPostgresPersistence({connectionString:f.serviceUrl,observeFailure:code=>{diagnostics.push(code);console.log('M41_SQLSTATE',code);}});t.after(()=>persistence.close());const files=createFileService(persistence,oss.store),value=canonicalFixture(),sourcePlan=planMigration(value,[mapping]),plan=canonicalPlan(value,sourcePlan,{actors:['usr_fixture']});assert.equal(plan.projects.filter(p=>p.setup).length,1);
 const preserved=await preserveMigration({value,plan:sourcePlan,expectedPlanHash:sourcePlan.planHash,scope:operator,files}),archiveFileId=preserved.preserved[0].id;
 const options={value,sourcePlan,plan,expectedPlanHash:plan.planHash,scope:operator,persistence,files,archiveFileId};let once=true;
 await assert.rejects(materializeCanonical({...options,boundary:async phase=>{if(phase==='before_project_commit')throw Error('precommit-cut');}}),{code:'PERSISTENCE_FAILED'});
 assert.equal((await env.admin.query('SELECT count(*)::int AS n FROM proposal.migration_items')).rows[0].n,0);
 await assert.rejects(materializeCanonical({...options,boundary:async phase=>{if(phase==='project_committed'&&once){once=false;throw Error('lost-commit-response');}}}),/lost-commit-response/);
 const result=await materializeCanonical(options);assert.equal(result.canonicalProjects,1);assert.equal(result.automaticDispatch,false);assert.equal(result.records,result.sourceRecords);assert.deepEqual(await materializeCanonical(options),result);
 const user=await scope(mapping.scope,{allowedActions:['project.read','file.read','document.view','document.edit']}),history=createMigrationHistory(f.persistence,files),rows=await history.list(user,{category:'project'});assert.equal(rows.length,1);assert.equal(rows[0].disposition,'canonical');
 const text=(await history.list(user,{category:'document',search:'bid_chapter'}))[0];assert((await history.read(user,text.id)).body_text.includes('历史人工正文'));
 const all=await history.list(user,{limit:100});assert(!JSON.stringify(all).includes('DO_NOT_EXPOSE'));assert(!all.some(r=>/runtime_output_internal|proposal_draft_private|bid_chapter_context/.test(r.title)));
 const proposals=createProposalService(f.persistence,files,async()=>[]),overview=await proposals.overview(user,plan.projects[0].id);assert.equal(overview.versions[0].configuration.version.label,plan.projects[0].setup.version.label);assert.equal(overview.adopted[plan.projects[0].versionId].length,1);
 const file=(await history.list(user,{category:'file'}))[0];assert.equal((await history.file(user,file.id,file.file_version_id)).sha256,value.objects[0].sha256);
 await assert.rejects(history.file(user,file.id,archiveFileId),{code:'FILE_NOT_FOUND'});
 const secret=(await env.admin.query("SELECT id FROM proposal.migration_items WHERE visibility='operator' LIMIT 1")).rows[0];assert(secret);await assert.rejects(history.read(user,secret.id),{code:'PROJECT_NOT_FOUND'});
 const documents=createDocumentService(f.persistence,files),meta=await documents.meta(user,file.file_version_id,{historyItemId:file.id});assert.equal(meta.editable,false);assert.equal(meta.name,'合成招标原文.md');assert.equal((await documents.content(user,file.file_version_id,{historyItemId:file.id})).sha256,value.objects[0].sha256);await assert.rejects(documents.register(user,file.file_version_id,{historyItemId:file.id}),{code:'DOCUMENT_READ_ONLY'});
 const wrong=await scope({...mapping.scope,tenantId:'10000000-0000-4000-a000-000000000002'},{allowedActions:['project.read','file.read']});assert.equal((await history.list(wrong)).length,0);await assert.rejects(history.read(wrong,text.id),{code:'PROJECT_NOT_FOUND'});await assert.rejects(history.file(user,text.id,file.file_version_id),{code:'FILE_NOT_FOUND'});
 const counts=(await env.admin.query('SELECT (SELECT count(*)::int FROM execution.runs) runs,(SELECT count(*)::int FROM proposal.projects WHERE current_configuration_revision_id IS NOT NULL) projects')).rows[0];assert.equal(counts.runs,0);assert.equal(counts.projects,1);
 const p=plan.projects[0];await env.admin.query("UPDATE proposal.projects SET name='用户已修改',revision=revision+1 WHERE id=$1",[p.id]);await assert.rejects(materializeCanonical(options),{code:'MIGRATION_TARGET_MODIFIED'});
 const privateId='90000000-0000-4000-a000-000000000001';
 await env.admin.query("INSERT INTO proposal.migration_items SELECT (jsonb_populate_record(NULL::proposal.migration_items,to_jsonb(i)||jsonb_build_object('id',$1::text,'source_key','private-policy-probe','visibility','private','owner_actor_ref','usr_other','body_text','private-owner-only'))).* FROM proposal.migration_items i WHERE i.id=$2",[privateId,text.id]);
 await assert.rejects(history.read(user,privateId),{code:'PROJECT_NOT_FOUND'});const otherUser=await scope(mapping.scope,{actor:{kind:'user',id:'usr_other'},allowedActions:['project.read','file.read']});assert.equal((await history.read(otherUser,privateId)).body_text,'private-owner-only');

 assert.equal(sha(Buffer.from(JSON.stringify(value))),sourcePlan.exportSha256);
});

test('M41 library file revisions materialize without execution and survive replay',{timeout:120000},async t=>{
 const env=await environment(),oss=await startOssFixture();t.after(async()=>{await oss.close();await env.close();});
 const value=canonicalFixture(),path=mapping.namespace+'/libraries/'+('a'.repeat(64))+'/project.db',bytes=Buffer.from('synthetic library snapshot'),file={path,size:bytes.length,sha256:sha(bytes)};
 value.sourceFiles.push(file);value.encryptedSnapshots.push({...file,base64:bytes.toString('base64')});value.sourceFingerprint=sha(Buffer.from(JSON.stringify(value.sourceFiles)));
 const original=value.containers[0].rows.files[0],rows={kv:[{key:'product-document:'+JSON.stringify(['bidproposal','library_item_fixture']),value:JSON.stringify({id:'library_item_fixture',markdown:JSON.stringify({name:'合成模板资料',category:'template_technical',versions:[{version:1,fileId:original.id,hash:original.hash,bytes:original.bytes},{version:2,fileId:original.id,hash:original.hash,bytes:original.bytes}]})})}],files:[original],task_instances:[],audit_events:[],journal:[]};
 value.containers.push({namespace:mapping.namespace,container:'libraries/'+('a'.repeat(64)),rows,sourceCounts:Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v.length]))});
 const f=await env.fixture({binding:mapping.scope}),operator=await scope(mapping.scope,{actor:{kind:'service',id:'migration_operator'},mode:'service',allowedActions:['migration.write','project.read','file.write','file.read']}),files=createFileService(f.persistence,oss.store),sourcePlan=planMigration(value,[mapping]),plan=canonicalPlan(value,sourcePlan,{actors:['usr_fixture']});
 const preserveOptions={value,plan:sourcePlan,expectedPlanHash:sourcePlan.planHash,scope:operator,files};let archivePreparedResolve,archiveReleaseResolve,archiveHeld=false;const archivePrepared=new Promise(r=>{archivePreparedResolve=r;}),archiveRelease=new Promise(r=>{archiveReleaseResolve=r;});
 const delayedArchive=preserveMigration({...preserveOptions,boundary:async phase=>{if(phase==='prepared'&&!archiveHeld){archiveHeld=true;archivePreparedResolve();await archiveRelease;}}});
 const preserved=await (async()=>{await archivePrepared;try{return await preserveMigration(preserveOptions);}finally{archiveReleaseResolve();}})();assert.deepEqual(await delayedArchive,preserved);
 const options={value,sourcePlan,plan,expectedPlanHash:plan.planHash,scope:operator,persistence:f.persistence,files,archiveFileId:preserved.preserved[0].id};
 let preparedResolve,releaseResolve;const preparedGate=new Promise(r=>{preparedResolve=r;}),releaseGate=new Promise(r=>{releaseResolve=r;});let held=false;
 const first=materializeCanonical({...options,boundary:async phase=>{if(phase==='file_prepared'&&!held){held=true;preparedResolve();await releaseGate;}}});
 const receipt=await (async()=>{await preparedGate;try{return await materializeCanonical(options);}finally{releaseResolve();}})();assert.deepEqual(await first,receipt);
 assert.equal(receipt.assets,1);assert.deepEqual(await materializeCanonical(options),receipt);const counts=(await env.admin.query('SELECT (SELECT count(*)::int FROM document.assets) assets,(SELECT count(*)::int FROM document.asset_versions) versions,(SELECT count(*)::int FROM execution.runs) runs')).rows[0];assert.deepEqual(counts,{assets:1,versions:2,runs:0});
});
