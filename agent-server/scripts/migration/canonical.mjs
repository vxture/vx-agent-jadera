import {gunzipSync} from 'node:zlib';
import {validateLegacyExport,assertExportPin,assertPlanPin,migrationId,sha} from './manifest.mjs';
import {assessLegacySources} from './sources.mjs';
import {emptySetup,configuration} from '../../dist/proposals/contracts.js';
import {queryStatement} from '../../dist/persistence/session.js';
import {assertScope} from '../../dist/scope.js';
import {bytesContent} from '../../dist/objects/integrity.js';
import {digest} from '../../dist/execution/contracts.js';
import {CloudError,ERROR_DEFINITIONS} from '../../dist/errors.js';
const fail=code=>{throw Object.hasOwn(ERROR_DEFINITIONS,code)?new CloudError(code):Object.assign(Error(code),{code});};
const parse=value=>{try{return JSON.parse(value);}catch{return null;}};
const hash=value=>sha(Buffer.from(JSON.stringify(value)));
const version='jadera-canonical-2';
const compareIdentifiers=(left,right)=>{if(left<right)return -1;return Number(left>right);};
const safeName=value=>String(value??'历史记录').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,500);
const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
function safeDocument(id,doc){
 const markdown=typeof doc.markdown==='string'?doc.markdown:'';
 if(!/^(bid_(requirements|plan|draft)$|bid_chapter_[a-f0-9-]+$|library_item_|runtime_auth_(proposal|compilation|sources|version_configuration))/.test(id))return null;
 const value=parse(markdown);
 const sanitize=(v,depth=0)=>{if(depth>12)return '[结构过深，原记录已保全]';if(Array.isArray(v))return v.slice(0,1000).map(x=>sanitize(x,depth+1));if(!v||typeof v!=='object')return typeof v==='string'?v.slice(0,200000):v;return Object.fromEntries(Object.entries(v).filter(([k])=>!/(secret|token|password|credential|authorization|reasoning|thought|prompt|trace|avatarSrc|endpoint|commands)/i.test(k)).map(([k,w])=>[k,sanitize(w,depth+1)]));};
 const text=typeof value==='string'?value:value?JSON.stringify(sanitize(value),null,2):markdown;
 return Buffer.byteLength(text)<=262144?text:null;
}
export function canonicalPlan(value,plan,{actors=/** @type {string[]} */([])}={}){
 validateLegacyExport(value);assertPlanPin(plan,plan.planHash);assertExportPin(value,plan);
 if(plan.mappings.length!==1)fail('MIGRATION_SCOPE_MISMATCH');const mapping=plan.mappings[0],scope=mapping.scope;
 if(!Array.isArray(actors)||new Set(actors).size!==actors.length||actors.some(a=>typeof a!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(a)))fail('MIGRATION_ACTOR_INVALID');
 const documents=[];for(const container of value.containers)for(const row of container.rows.kv){if(!row.key.startsWith('product-document:'))continue;const key=parse(row.key.slice(17)),doc=parse(row.value);if(!Array.isArray(key)||key[0]!=='bidproposal'||!doc)continue;documents.push({container:container.container,key:key[1],doc,value:parse(doc.markdown)});}
 const assessment=assessLegacySources(value),projects=[],memberships=new Map();
 for(const d of documents.filter(d=>d.key.startsWith('runtime_auth_compilation_'))){
  const g=d.value;if(!g||d.key!=='runtime_auth_compilation_'+g.rootId||!Array.isArray(g.items))fail('MIGRATION_GROUP_INVALID');
  for(const entry of g.items){if(!/^prj_[a-f0-9]+$/.test(entry.id)||!Number.isInteger(entry.number)||entry.number<1||memberships.has(entry.id))fail('MIGRATION_GROUP_CONFLICT');memberships.set(entry.id,{rootId:g.rootId,versionNo:entry.number,versionLabel:safeName(entry.label),versionNumberRecorded:true,projectName:safeName(g.projectName)});}
 }
 const assets=documents.filter(d=>d.key.startsWith('library_item_')&&d.container.startsWith('libraries/')).map(d=>{
  const a=d.value,versions=Array.isArray(a?.versions)?a.versions:[],valid=versions.length>0&&versions.every(v=>Number.isSafeInteger(v.version)&&v.version>0&&value.containers.some(c=>c.namespace===mapping.namespace&&c.rows.files.some(f=>f.id===v.fileId&&f.hash===v.hash&&f.bytes===v.bytes)))&&new Set(versions.map(v=>v.version)).size===versions.length;
  return {container:d.container,legacyId:d.key,id:migrationId(scope,'asset',d.container+'/'+d.key),name:safeName(a?.name??d.key),kind:String(a?.category??'').startsWith('template')?'template':['knowledge','case'].includes(a?.category)?'knowledge':'enterprise_material',versions:valid?versions.sort((a,b)=>a.version-b.version).map(v=>({id:migrationId(scope,'asset-version',d.key+'/'+v.version),legacyFileId:v.fileId,sourceHash:v.hash,version:v.version})):[],reason:valid?'canonical_asset':'asset_version_missing'};
 });
 for(const source of assessment.projects){
  const legacy=source.legacyId,group=memberships.get(legacy)??{rootId:legacy,versionNo:null,versionLabel:null,versionNumberRecorded:false},projectDoc=documents.find(d=>d.key==='runtime_auth_proposal_'+legacy),registry=documents.find(d=>d.key==='runtime_auth_sources_'+legacy),setupDoc=documents.find(d=>d.container==='projects/'+legacy&&d.key==='runtime_auth_version_configuration');
  let setup=null,reason='missing_configuration';
  if(source.status==='source_reconciled'&&projectDoc&&setupDoc){
   const base=emptySetup(),raw=setupDoc.value.value,project=projectDoc.value.value;
   if(actors.includes(project.ownerId)&&actors.includes(raw.ownerId)){
    base.project={...base.project,...project};base.version={...base.version,...Object.fromEntries(Object.entries(raw).filter(([k])=>Object.hasOwn(base.version,k)))};
    base.version.requirements={...base.version.requirements,...raw.requirements,targetPages:raw.requirements.targetPages??raw.requirements.pages};
    base.version.requirements.volume=raw.requirements.volume==='combined'?'comprehensive':raw.requirements.volume;
    // Legacy format choices are retained as history; native config only takes verified compatible fields.
    base.version.pageFurniture={...emptySetup().version.pageFurniture,...raw.pageFurniture,start:raw.pageFurniture?.start??raw.pageFurniture?.startAt??1};
    base.files=registry.value.entries.filter(e=>e.id===registry.value.mainSourceId).map(e=>({fileVersionId:migrationId(scope,'canonical-file',e.fileId),purpose:'main',issuer:'',sourceRef:e.id,publishedAt:''}));
    try{setup=configuration(base,true);reason='canonical_configuration';}catch{reason='configuration_incompatible';}
   }else reason='owner_unverified';
  }
  projects.push({legacyId:legacy,id:migrationId(scope,'canonical-project',group.rootId),group,versionId:migrationId(scope,'canonical-version',legacy),source,setup,reason,name:safeName(projectDoc?.value?.value?.name??group.projectName??legacy),registry:registry?.value??null});
 }
 const body={schema:'jadera-canonical-plan/1',version,sourceFingerprint:value.sourceFingerprint,sourcePlanHash:plan.planHash,exportHash:plan.exportSha256,scope,actors:[...actors].sort(compareIdentifiers),assessmentHash:assessment.assessmentHash,projects,assets,logicalProjectGroups:new Set(projects.map(p=>p.group.rootId)).size,automaticDispatch:false};
 return {...body,planHash:hash(body)};
}
export async function materializeCanonical({value,sourcePlan,plan,expectedPlanHash,scope,persistence,files,archiveFileId,boundary}){
 assertScope(scope,'migration.write');assertScope(scope,'file.read');assertScope(scope,'file.write');
 const {planHash,...body}=plan;if(expectedPlanHash!==planHash||hash(body)!==planHash||plan.version!==version)fail('MIGRATION_PLAN_CHANGED');
 assertExportPin(value,sourcePlan);assertPlanPin(sourcePlan,plan.sourcePlanHash);
 if(['tenantId','workspaceId','productId'].some(k=>scope[k]!==plan.scope[k])||(scope.orgId??null)!==(plan.scope.orgId??null))fail('MIGRATION_SCOPE_MISMATCH');
 if(scope.actor.kind!=='service')fail('MIGRATION_OPERATOR_REQUIRED');
 const archive=await files.read(scope,archiveFileId);if(!archive||sha(gunzipSync(archive.verifiedBytes,{maxOutputLength:256*1024*1024}))!==plan.exportHash)fail('MIGRATION_ARCHIVE_MISSING');
 const id=(kind,key)=>migrationId(scope,kind,key),batchId=id('batch',plan.sourceFingerprint),now=new Date().toISOString();
 const common={tenant_id:scope.tenantId,workspace_id:scope.workspaceId,product_id:scope.productId,org_id:scope.orgId??null};
 const actor={actor_kind:scope.actor.kind,actor_ref:scope.actor.id};
 const query=(t,k,args=[])=>(queryStatement(t,k,args));
 const insert=(t,k,record)=>query(t,k,[JSON.stringify({...common,...record})]);
 function item(container,key,source,extra={}){return {id:id('item',container+'/'+key),...common,created_at:now,visibility:'workspace',owner_actor_ref:null,batch_id:batchId,container_key:container,source_key:key,source_hash:hash(source),category:'other',disposition:'historical',reason_code:'legacy_contract_not_current_execution',title:safeName(key),source_time:null,project_id:null,compilation_version_id:null,file_version_id:null,body_text:null,safe_metadata:{},...extra};}
 const fileMap=new Map();
 for(const container of value.containers){for(const f of container.rows.files){
  const target=id('canonical-file',f.id),object=value.objects.find(o=>o.sha256===f.hash);if(!object)fail('MIGRATION_FILE_MISSING');
  if(fileMap.has(f.id)&&fileMap.get(f.id).hash!==f.hash)fail('MIGRATION_FILE_CONFLICT');
  const name=safeName(f.name??f.filename??f.originalName??f.id).replace(/[\\/]/g,'_').slice(0,255),mime=typeof f.media_type==='string'?f.media_type:typeof f.mediaType==='string'?f.mediaType:typeof f.mime==='string'?f.mime:'application/octet-stream';
  const prepared=await files.prepare(scope,{id:target,name,mime,sha256:f.hash,size:f.bytes,purpose:'main',origin:'external'});
  if(prepared.status!=='confirmed'){await files.upload(scope,target,bytesContent(Buffer.from(object.base64,'base64')));await boundary?.('file_uploaded',target);await files.confirm(scope,target);}
  const read=await files.read(scope,target);if(read.sha256!==f.hash||read.size!==f.bytes)fail('MIGRATION_TARGET_HASH');fileMap.set(f.id,{id:target,hash:f.hash});
 }}
 const sourceCount=value.containers.reduce((n,c)=>n+1+Object.values(c.rows).reduce((a,r)=>a+r.length,0),0);
 await persistence.transaction(scope,'migration.write',async t=>{
  await query(t,'mgLock',[batchId]);const old=(await query(t,'mgBatch',[batchId])).rows[0];
  if(old){if(old.source_fingerprint!==plan.sourceFingerprint||old.export_hash!==plan.exportHash||old.mapping_hash!==planHash||old.archive_file_version_id!==archiveFileId)fail('MIGRATION_PLAN_CHANGED');return;}
  await insert(t,'mgBatchInsert',{id:batchId,created_at:now,updated_at:now,revision:0,source_fingerprint:plan.sourceFingerprint,export_hash:plan.exportHash,mapping_hash:planHash,importer_version:version,source_namespace:sourcePlan.namespaces[0],status:'prepared',...actor,source_record_count:sourceCount,archive_file_version_id:archiveFileId});
 });
 for(const container of value.containers){
  const project=plan.projects.find(p=>'projects/'+p.legacyId===container.container),pid=project?.setup?project.id:null,vid=project?.setup?project.versionId:null;
  const items=[item(container.container,'container',container.container,{category:project?'project':'library',disposition:project?.setup?'canonical':project?'quarantined':'historical',reason_code:project?.reason??'library_preserved',title:project?.name??'历史资料库',project_id:pid,compilation_version_id:vid,safe_metadata:{sourceCounts:container.sourceCounts,legacyId:project?.legacyId??null,group:project?.group??null}})];
  for(const [table,rows]of Object.entries(container.rows))for(const row of rows){
   const key=table+':'+String(row[table==='kv'?'key':table==='files'||table==='task_instances'?'id':'seq']);const out=item(container.container,key,row,{project_id:pid,compilation_version_id:vid});
   if(table==='files'){out.category='file';out.file_version_id=fileMap.get(row.id).id;out.title=safeName(row.name??row.filename??row.id);out.reason_code='immutable_original';}
   else if(table==='task_instances'){const data=parse(row.data)??{};out.category='task';out.title=safeName(data.title??data.name??row.id);out.safe_metadata={legacyState:String(data.state??'unknown'),automaticDispatch:false};out.reason_code='historical_no_authorization';}
   else if(table==='audit_events'||table==='journal'){out.category=table==='journal'?'journal':'audit';out.visibility='operator';out.reason_code='immutable_source_event';}
   else if(table==='kv'){
    const doc=parse(row.value),pair=parse(String(row.key).slice(17)),docId=Array.isArray(pair)?pair[1]:String(row.key);out.category='document';out.title=safeName(doc?.title??({bid_requirements:'历史需求',bid_plan:'历史目录',bid_draft:'历史正文',runtime_auth_version_configuration:'历史版本配置'}[docId]??(docId.startsWith('runtime_auth_proposal_')?'历史项目登记':docId.startsWith('runtime_auth_sources_')?'历史文件登记':docId.startsWith('runtime_auth_compilation_')?'历史版本登记':docId.startsWith('library_item_')?parse(doc?.markdown)?.name:docId.startsWith('bid_chapter_')?'历史章节 · '+docId.slice(12,20):docId)));out.source_time=date(doc?.updatedAt??doc?.createdAt);
    const sensitive=/(auth|token|secret|credential|session|reasoning|assistant|chat|private|draft|trace|input|runtime_result|runtime_output)/i.test(docId)&&docId!=='bid_draft'&&!/^runtime_auth_(proposal|compilation|sources|version_configuration)/.test(docId);
    if(sensitive||!safeDocument(docId,doc??{})){out.visibility='operator';out.disposition='redacted';out.reason_code='private_or_internal_source';}
    else if(doc){out.body_text=safeDocument(docId,doc);out.reason_code=out.body_text?'legacy_business_readonly':'legacy_metadata_only';}
    out.safe_metadata={legacyId:safeName(docId),rawPreserved:true,executable:false};
   }
   items.push(out);
  }
  await persistence.transaction(scope,'migration.write',async t=>{
   await query(t,'mgLock',[batchId]);const existing=(await query(t,'mgBatchItems',[batchId])).rows.filter(x=>x.container_key===container.container);
   if(existing.length){if(existing.length!==items.length||existing.some(e=>!items.some(i=>i.id===e.id&&i.source_hash===e.source_hash)))fail('MIGRATION_TARGET_CONFLICT');
    if(project?.setup){const actual=(await query(t,'mgProjectSnapshot',[pid])).rows[0]?.snapshot,receipt=existing.find(e=>e.source_key==='container');if(!actual||digest(actual)!==receipt?.safe_metadata?.targetHash)fail('MIGRATION_TARGET_MODIFIED');}
    for(const a of plan.assets.filter(a=>a.container===container.container&&a.versions.length)){const state=(await query(t,'mgAssetSnapshot',[a.id])).rows[0]?.snapshot,receipt=existing.find(e=>e.safe_metadata?.assetId===a.id);if(!state||digest(state)!==receipt?.safe_metadata?.targetHash)fail('MIGRATION_TARGET_MODIFIED');}
    return;
   }
   if(project?.setup){
    if((await query(t,'mgProjectRead',[pid])).rows.length)fail('MIGRATION_TARGET_CONFLICT');
    const cfg=project.setup,pc=id('project-config',project.legacyId),vc=id('version-config',project.legacyId),main=project.registry.entries.find(e=>e.id===project.registry.mainSourceId),sid=id('source',project.legacyId),sv=id('source-version',project.legacyId),bid=id('basis',project.legacyId);
    await insert(t,'mgProjectInsert',{id:pid,name:cfg.project.name,business_number:cfg.project.number,status:'draft',current_configuration_revision_id:pc,current_main_source_version_id:null});
    await insert(t,'mgProjectConfig',{id:pc,project_id:pid,configuration:cfg.project,...actor});
    await insert(t,'mgVersionInsert',{id:vid,project_id:pid,name:cfg.version.label,response_scope:{mode:cfg.version.scopeMode,lot:cfg.version.lot},display_version_no:String(project.group.versionNo??1),status:'draft',current_configuration_revision_id:vc});
    await insert(t,'mgVersionConfig',{id:vc,project_id:pid,compilation_version_id:vid,configuration:{version:cfg.version,files:cfg.files},project_configuration_revision_id:pc,project_snapshot:cfg.project,...actor});
    await insert(t,'mgSourceInsert',{id:sid,project_id:pid,purpose:'main',issuer:'',source_ref:main.id,status:'active',current_source_version_id:sv});
    // The domain permits exactly one main source per project. Replacements are
    // immutable versions of that source, in original chronological order.
    for(const e of project.registry.entries.filter(e=>e.id!==main.id&&!['attachment','clarification'].includes(e.role)).sort((a,b)=>String(a.addedAt??'').localeCompare(String(b.addedAt??''))))await insert(t,'mgSourceVersion',{id:id('historical-source-version',project.legacyId+'/'+e.id),project_id:pid,source_id:sid,file_version_id:fileMap.get(e.fileId).id,published_at:date(e.publishedAt),sha256:e.hash});
    await insert(t,'mgSourceVersion',{id:sv,project_id:pid,source_id:sid,file_version_id:fileMap.get(main.fileId).id,published_at:date(main.publishedAt),sha256:main.hash});await query(t,'mgProjectMain',[pid,sv]);
    await insert(t,'mgBasis',{id:bid,project_id:pid,compilation_version_id:vid,main_source_version_id:sv,scope_fingerprint:digest({scope:{mode:cfg.version.scopeMode,lot:cfg.version.lot},sources:[{id:sv,hash:main.hash}]}),...actor});
    await insert(t,'mgBasisEntry',{id:id('basis-entry',project.legacyId),project_id:pid,compilation_version_id:vid,basis_revision_id:bid,source_version_id:sv,adoption_role:'main',effective_scope:{mode:cfg.version.scopeMode,lot:cfg.version.lot}});
    await query(t,'mgVersionBasis',[vid,bid]);
    for(const e of project.registry.entries.filter(e=>e.id!==main.id&&['attachment','clarification'].includes(e.role))){
     const sourceId=id('historical-source',project.legacyId+'/'+e.id),sourceVersionId=id('historical-source-version',project.legacyId+'/'+e.id),purpose=['attachment','clarification'].includes(e.role)?e.role:'main';
     await insert(t,'mgSourceInsert',{id:sourceId,project_id:pid,purpose,issuer:typeof e.source==='string'?e.source:'',source_ref:e.id,status:purpose==='main'?'superseded':'active',current_source_version_id:sourceVersionId});
     await insert(t,'mgSourceVersion',{id:sourceVersionId,project_id:pid,source_id:sourceId,file_version_id:fileMap.get(e.fileId).id,published_at:date(e.publishedAt),sha256:e.hash});
    }
    items[0].safe_metadata.targetHash=digest((await query(t,'mgProjectSnapshot',[pid])).rows[0].snapshot);
   }
   for(const a of plan.assets.filter(a=>a.container===container.container)){
    const record=items.find(i=>i.safe_metadata.legacyId===a.legacyId);if(!record)fail('MIGRATION_RECONCILIATION_FAILED');record.reason_code=a.reason;
    if(a.versions.length){
     await insert(t,'mgAsset',{id:a.id,kind:a.kind,status:'active',current_version_id:a.versions.at(-1).id});
     for(const v of a.versions)await insert(t,'mgAssetVersion',{id:v.id,asset_id:a.id,file_version_id:fileMap.get(v.legacyFileId).id,metadata:{legacyVersion:v.version,sourceHash:v.sourceHash,name:a.name,importedReadonly:true}});
     record.disposition='canonical';record.safe_metadata.assetId=a.id;record.safe_metadata.targetHash=digest((await query(t,'mgAssetSnapshot',[a.id])).rows[0].snapshot);
    }
   }
   for(const record of items)await insert(t,'mgItemInsert',record);
   await boundary?.('before_project_commit',container.container);
  });await boundary?.('project_committed',container.container);
 }
 const result=await persistence.transaction(scope,'migration.write',async t=>{await query(t,'mgLock',[batchId]);const rows=(await query(t,'mgBatchItems',[batchId])).rows;if(rows.length!==sourceCount)fail('MIGRATION_RECONCILIATION_FAILED');await query(t,'mgBatchFinish',[batchId]);return rows;});
 return {schema:'jadera-canonical-receipt/1',planHash,batchId,sourceFingerprint:plan.sourceFingerprint,records:result.length,sourceRecords:sourceCount,canonicalProjects:plan.projects.filter(p=>p.setup).length,historicalProjectContainers:plan.projects.filter(p=>!p.setup).length,logicalProjectGroups:plan.logicalProjectGroups,assets:plan.assets.filter(a=>a.versions.length).length,files:fileMap.size,canonicalMaterialized:true,automaticDispatch:false,productionReady:false};
}
