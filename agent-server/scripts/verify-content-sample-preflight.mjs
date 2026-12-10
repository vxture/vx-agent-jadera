/** Plan630: saved real input + current runtime, disposable PG/OSS, no paid transport. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {environment} from '../test-support/r21-fixtures.mjs';
import {scope} from '../test-support/database-fixtures.mjs';
import {startOssFixture} from '../test-support/oss-fixture.mjs';
import {readModel,repositoryRoot} from './data-model.mjs';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createFileService} from '../dist/files/service.js';
import {createWritingWorkflow} from '../dist/writing/workflow.js';
import {writingUnits} from '../dist/writing/context.js';
import {createDeliveryWorkflow} from '../dist/delivery/workflow.js';
import {createContentWorkflow} from '../dist/content/workflow.js';

const args=process.argv.slice(2);assert.deepEqual(args.filter((_,i)=>i%2===0),['--sample','--out']);assert.equal(args.length,4);
const output=path.resolve(args[3]);assert(output.startsWith(path.join(repositoryRoot,'out')+path.sep));fs.mkdirSync(output,{recursive:false});
const paths=['out/r34-evidence/live/private-checkpoint.json','out/r34-evidence/live/private-current-view.json','out/r34-evidence/live/authorized-calls.json','out/markdown-evidence/live/authorized-calls.json'].map(p=>path.join(repositoryRoot,p));
const hash=b=>createHash('sha256').update(b).digest('hex'),inputs=paths.map(p=>fs.readFileSync(p)),inputHashes=inputs.map(hash),checkpoint=JSON.parse(inputs[0]),previous=JSON.parse(inputs[1]);
const save=(name,value)=>fs.writeFileSync(path.join(output,name),typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
const result={schema:'jadera-full-sample-preflight/1',status:'incomplete',phase:'inputs',newModelCalls:0,newParsingCalls:0,newOfficeCalls:0,productionChanges:0,identity:'local protocol fixture with preserved saved Scope; not production authorization',inputHashes};let env,oss,persistence;
try{
 const bytes=fs.readFileSync(path.resolve(args[1]));assert.equal(hash(bytes),'846bc6e4aaae8c8039c4b3bdc33f75a4eac30898950858bde5db57e037407dcf');result.sourceHash=hash(bytes);
 const project=checkpoint.rows['proposal.projects'].find(p=>p.id===previous.tender.project.id);assert(project);const pid=project.id,vid=previous.tender.version.id,binding={tenantId:project.tenant_id,workspaceId:project.workspace_id,productId:project.product_id};
 result.phase='restore';env=await environment();oss=await startOssFixture();for(const o of checkpoint.objects)oss.records.set(o.key,Buffer.from(o.base64,'base64'));
 await env.admin.query('BEGIN');try{await env.admin.query('SET CONSTRAINTS ALL DEFERRED');for(const table of readModel().tables){const name=table.schema+'.'+table.name,columns=table.columns.map(c=>c.name);for(const row of checkpoint.rows[name]??[])await env.admin.query('INSERT INTO '+name+'('+columns.join(',')+') OVERRIDING SYSTEM VALUE SELECT '+columns.join(',')+' FROM jsonb_populate_record(NULL::'+name+',$1::jsonb)',[JSON.stringify(row)]);}
  for(const q of (await env.admin.query("SELECT table_schema,table_name,column_name,pg_get_serial_sequence(quote_ident(table_schema)||'.'||quote_ident(table_name),column_name) seq FROM information_schema.columns WHERE is_identity='YES' AND table_schema IN ('proposal','execution','document')")).rows)if(q.seq)await env.admin.query('SELECT setval($1,greatest(coalesce((SELECT max('+q.column_name+') FROM '+q.table_schema+'.'+q.table_name+'),1),1),true)',[q.seq]);await env.admin.query('COMMIT');
 }catch(e){await env.admin.query('ROLLBACK');throw e;}
 persistence=createPostgresPersistence({connectionString:env.serviceUrl});const files=createFileService(persistence,oss.store),getScope=()=>scope(binding,{actor:{kind:'service',id:'r34-acceptance'},mode:'service',allowedActions:['project.read','project.write','file.read','file.write','execution.read','execution.work','execution.control','capability.invoke'],expiresAtMs:Date.now()+120000});
 const deny=async()=>{throw Error('Plan630 forbids all external capability calls');},services={token:deny,atlas:deny,runos:deny};
 const writing=createWritingWorkflow({persistence,files,getScope,services,endpointCode:'disabled-preflight',providerVersion:'disabled-preflight',purpose:'acceptance',authorizeCost:deny}),delivery=createDeliveryWorkflow({persistence,files,getScope});
 result.phase='runtime-read';const view=await writing.read(pid,vid),contexts=view.chapters.map(c=>{const u=view.allUnits.find(u=>u.chapterId===c.id);return {...c,current_revision_id:u?u.baseRevisionId:c.current_revision_id};}),full=writingUnits(await getScope(),view.tender,contexts,view.facts);
 assert.equal(view.tender.requirements.length,33);assert.equal(view.tender.nodes.length,12);assert.equal(view.allUnits.length,16);assert.equal(view.tender.citations.length,55);assert(view.tender.sources.some(s=>s.sha256===result.sourceHash));
 const heads=new Map(await Promise.all(view.chapters.filter(c=>c.artifact_id).map(async c=>[c.id,await writing.service.load(await getScope(),pid,c.artifact_id)])));
 const current=view.allUnits.map(u=>{const chapter=view.chapters.find(c=>c.id===u.chapterId),head=heads.get(u.chapterId);const adoption=view.adoptions.find(a=>a.unit_key===u.key&&a.input_fingerprint===u.fingerprint&&chapter?.current_revision_id&&(chapter.current_revision_id===a.chapter_revision_id||head?.partCandidateIds?.includes(a.candidate_id)));return {key:u.key,logicalKey:u.logicalKey,requirements:u.requirements.map(r=>r.id),adopted:!!adoption,fingerprint:u.fingerprint,blockedBy:full.evidenceRequests.filter(r=>r.units.includes(u.key)).map(r=>r.kind)};});
 result.baseline={requirements:33,citations:55,sourceUnits:view.tender.units.length,nodes:12,units:16,facts:view.facts.length,materials:view.tender.materials.length,bidderMissing:!view.tender.config.bidder.trim(),selectedPolicy:view.workflow.policy.chapterKeys,selectedUnits:view.units.length,currentMatchingAdoptions:current.filter(u=>u.adopted).length,missingAdoptions:current.filter(u=>!u.adopted).length};
 result.gates={selectedRequests:view.evidenceRequests.map(r=>({kind:r.kind,units:r.units.length,requirements:r.requirements.length})),fullRequests:full.evidenceRequests.map(r=>({kind:r.kind,units:r.units.length,requirements:r.requirements.length})),runtimeFullRequests:view.allEvidenceRequests?.length??null,fullWaitingNodes:full.waiting.length,fullWritableNodes:full.handoff.preflight.filter(p=>p.state==='writable').length,directlyBlockedUnits:current.filter(u=>u.blockedBy.length).length,waitingUnits:current.filter(u=>full.waiting.some(p=>p.key===u.logicalKey)).length,independentMissingUnits:current.filter(u=>!u.adopted&&full.handoff.preflight.some(p=>p.key===u.logicalKey&&p.state==='writable')).map(u=>u.key)};
 const parent=createContentWorkflow({persistence,files,getScope,services,endpointCode:'disabled-preflight',providerVersion:'disabled-preflight',purpose:'acceptance',budget:{calls:24,input:393216,output:36864,providers:{atlas:24,runos:0}},authorizeCost:deny}),shared=await parent.read(pid,vid);
 result.gates.contentTargetEvidenceGroups=shared.evidenceRequests.filter(r=>r.kind!=='decision'&&r.kind!=='input').length;assert.equal(result.gates.contentTargetEvidenceGroups,5);
 const preview=await delivery.service.preview(await getScope(),pid,vid,'draft','md');result.delivery={canAssemble:preview.canAssemble,chapters:preview.snapshot.chapters.length,outlineSections:preview.snapshot.outline?.length??null,fullContentNodes:view.tender.nodes.filter(n=>n.section_spec.role==='content').length,diagnostics:preview.snapshot.diagnostics.map(d=>({code:d.code,blocking:d.blocking}))};
 save('private-runtime-view.json',view);save('private-full-projection.json',full);save('private-units.json',current);save('private-snapshot.json',preview.snapshot);
 result.phase='draft';if(preview.canAssemble){const key=randomUUID();let run=await delivery.start(pid,vid,{schemaVersion:1,requestId:key,idempotencyKey:key,expectedRevision:'0',payload:{mode:'draft',formats:['md'],fingerprint:preview.fingerprint}});for(let i=0;i<8&&run.state!=='succeeded';i++){await delivery.tick('full-sample-zero-paid');run=(await delivery.read(pid,vid)).deliveries.at(-1)?.execution??run;}assert.equal(run.state,'succeeded');const list=await delivery.read(pid,vid),saved=list.deliveries.find(d=>d.run_id===run.runId);assert(saved);const downloaded=await delivery.service.download(await getScope(),pid,vid,saved.id,'md');save('full-sample-draft.md',downloaded.bytes);result.delivery.download={bytes:downloaded.bytes.length,sha256:hash(downloaded.bytes),draft:saved.status==='draft'};}
 result.units=current;result.status='preflight-complete';
}catch(e){result.errorCode=e.code??'PREFLIGHT_FAILED';save('private-error.txt',String(e.stack));process.exitCode=1;}
finally{
 for(let i=0;i<paths.length;i++)assert.equal(hash(fs.readFileSync(paths[i])),inputHashes[i]);result.savedInputsUnchanged=true;
 save('results.json',result);await persistence?.close();await oss?.close();await env?.close();console.log(JSON.stringify({status:result.status,phase:result.phase,errorCode:result.errorCode,baseline:result.baseline,gates:result.gates,delivery:result.delivery,newModelCalls:0,newParsingCalls:0,productionChanges:0}));
}
