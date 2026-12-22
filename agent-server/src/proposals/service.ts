import {documentContextHash} from '../documents/service.js';
import {randomUUID} from "node:crypto";
import type {QueryResultRow} from "pg";
import {CloudError} from "../errors.js";
import {assertScope,type Scope} from "../scope.js";
import type {PersistencePort,TransactionContext} from "../ports.js";
import {queryStatement} from "../persistence/session.js";
import {data,digest,type Data} from "../execution/contracts.js";
import {rows as executionRows,record,type Run} from "../execution/repository.js";
import {configuration,emptySetup,id,revision,type SetupConfiguration,type SourceInput,type Member} from "./contracts.js";
import type {createFileService} from "../files/service.js";

type Row=QueryResultRow&{id:string;rev:string};
type Tx=TransactionContext;
export interface Command {schemaVersion:1;requestId:string;idempotencyKey:string;expectedRevision:string;payload:Data}
export interface Changes {kind:"project"|"version"|"main"|"adoption";projectId:string;versionId?:string;value:Data;files?:SourceInput[]}
const scoped=(s:Scope)=>[s.tenantId,s.workspaceId,s.productId];
const rows=async(t:Tx,key:string,args:readonly unknown[]=[])=> (await queryStatement<Row>(t,key,args)).rows;
const first=async(t:Tx,key:string,args:readonly unknown[]=[])=> (await rows(t,key,args))[0];
const common=(s:Scope)=>({tenant_id:s.tenantId,workspace_id:s.workspaceId,product_id:s.productId,org_id:s.orgId??null,actor_kind:s.actor.kind,actor_ref:s.actor.id});
async function insert(t:Tx,key:string,projectId:string|null,value:object):Promise<Row>{
 const row=await first(t,"prInsert_"+key,[JSON.stringify({id:randomUUID(),...common(t.scope),...(projectId?{project_id:projectId}:{}),...value})]);
 if(!row)throw new CloudError("PERSISTENCE_FAILED");return row;
}
function requireRow(row:Row|undefined):Row{if(!row)throw new CloudError("PROJECT_NOT_FOUND");return row;}
function writable(p:Row){if(p.status==="archived"||p.deleted_at)throw new CloudError("PROJECT_READ_ONLY");}
function cas(p:Row,expected:string){if(p.rev!==expected)throw new CloudError("REVISION_CONFLICT");}
function command(v:Command):Command{
 const c=data(v);
 if(Object.keys(c).sort((a,b)=>a.localeCompare(b,"en")).join()!=="expectedRevision,idempotencyKey,payload,requestId,schemaVersion"||c.schemaVersion!==1||![c.idempotencyKey,c.requestId].every(x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(x)))throw new CloudError("CONTRACT_INVALID");
 return {schemaVersion:1,requestId:String(c.requestId),idempotencyKey:String(c.idempotencyKey),expectedRevision:revision(c.expectedRevision),payload:data(c.payload)};
}
function scopeOf(v:SetupConfiguration){return {mode:v.version.scopeMode,lot:v.version.lot};}
async function project(t:Tx,projectId:string,lock=false){return requireRow(await first(t,lock?"prProjectLock":"prProjectRead",[id(projectId)]));}
async function version(t:Tx,projectId:string,versionId:string){return requireRow(await first(t,"prVersionLock",[id(projectId),id(versionId)]));}
async function audit(t:Tx,pid:string,vid:string|null,kind:string,value:Data){await insert(t,"change",pid,{compilation_version_id:vid,kind,change_hash:digest(value),details:value});}
async function editableVersion(t:Tx,pid:string,vid:string){
 const v=await version(t,pid,vid);
 if(v.status==="archived"||await first(t,"prFormalRead",[pid,vid]))throw new CloudError("PROJECT_READ_ONLY");
 return v;
}
async function confirmed(t:Tx,fileId:string,own=true){
 assertScope(t.scope,"file.read");const f=await first(t,"prFileRead",[id(fileId)]);
 if(!f||own&&(f.actor_kind!==t.scope.actor.kind||f.actor_ref!==t.scope.actor.id))throw new CloudError("FILE_NOT_FOUND");return f;
}
async function fileInputs(t:Tx,value:SetupConfiguration,owned=true){
 let total=0;
 for(const f of value.files){const row=await confirmed(t,f.fileVersionId,owned);total+=Number(row.size);if(f.displayName&&f.displayName!==row.display_name)throw new CloudError("CONTRACT_INVALID");
  if(["main","attachment","clarification"].includes(f.purpose)&&row.origin!=="external")throw new CloudError("CONTRACT_INVALID");
  if(f.purpose==="template"&&!String(row.display_name).toLowerCase().endsWith('.docx'))throw new CloudError("CONTRACT_INVALID");
 }
 if(total>20*1024*1024)throw new CloudError("CONTRACT_INVALID");
 if(value.version.templateFileId&&!value.files.some(f=>f.fileVersionId===value.version.templateFileId&&f.purpose==="template"))throw new CloudError("CONTRACT_INVALID");
}
async function addSource(t:Tx,p:Row,f:SourceInput,previous?:Row){
 const file=await confirmed(t,f.fileVersionId);
 const bindings=await rows(t,"prFileBindings",[f.fileVersionId]);if(bindings.length&&!bindings.some(b=>b.project_id===p.id))throw new CloudError("FILE_NOT_FOUND");
 if(!["main","attachment","clarification"].includes(f.purpose)||file.origin!=="external")throw new CloudError("CONTRACT_INVALID");
 const source=previous??await insert(t,"source",p.id,{purpose:f.purpose,issuer:f.issuer||null,source_ref:f.sourceRef||null,status:"active"});
 const sv=await insert(t,"sourceVersion",p.id,{source_id:source.id,file_version_id:file.id,published_at:f.publishedAt?f.publishedAt+"T00:00:00Z":null,supersedes_source_version_id:previous?.current_source_version_id??null,sha256:file.sha256});
 await rows(t,"prSourceCurrent",[source.id,sv.id]);return sv;
}
async function versionFiles(t:Tx,p:Row,value:SetupConfiguration){
 const sources=await rows(t,"prSourcesRead",[p.id]);
 if(value.files.filter(f=>f.purpose==="main").length!==1||value.files.some(f=>f.purpose==="main"&&!sources.some(s=>s.source_version_id===p.current_main_source_version_id&&s.file_version_id===f.fileVersionId)))throw new CloudError("SOURCE_LOCKED");
 for(const f of value.files){
  const bindings=await rows(t,"prFileBindings",[f.fileVersionId]);
  if(bindings.length&&!bindings.some(b=>b.project_id===p.id))throw new CloudError("FILE_NOT_FOUND");
  await confirmed(t,f.fileVersionId,!bindings.length);
  if(["attachment","clarification"].includes(f.purpose)&&!sources.some(s=>s.file_version_id===f.fileVersionId&&s.purpose===f.purpose))throw new CloudError("FILE_NOT_FOUND");
 }
 await fileInputs(t,value,false);
}
async function basis(t:Tx,p:Row,v:Row,main:string,sourceIds:string[]){
 const sources=await rows(t,"prSourcesRead",[p.id]);
 const selected=[...new Set([main,...sourceIds])].map(sid=>{const source=sources.find(s=>s.source_version_id===sid);if(!source)throw new CloudError("FILE_NOT_FOUND");return source;});
 if(selected.filter(s=>s.purpose==="main").length!==1||!selected.some(s=>s.source_version_id===main&&s.purpose==="main"))throw new CloudError("SOURCE_LOCKED");
 const b=await insert(t,"basis",p.id,{compilation_version_id:v.id,main_source_version_id:main,scope_fingerprint:digest({scope:v.response_scope,sources:selected.map(s=>({id:s.source_version_id,hash:s.sha256})).sort((a,b)=>String(a.id).localeCompare(String(b.id)))})});
 for(const s of selected)await insert(t,"basisEntry",p.id,{compilation_version_id:v.id,basis_revision_id:b.id,source_version_id:s.source_version_id,adoption_role:s.purpose,effective_scope:v.response_scope});
 await rows(t,"prVersionBasis",[v.id,b.id]);return b;
}
async function saveVersion(t:Tx,p:Row,v:Row,value:SetupConfiguration,refreshProject=true){
 const snapshot=refreshProject?{...data(p.configuration??{}),name:p.name,number:p.business_number}:data(v.project_snapshot??{});
 const config=await insert(t,"versionConfiguration",p.id,{compilation_version_id:v.id,configuration:data({version:value.version,files:value.files}),project_configuration_revision_id:p.current_configuration_revision_id,project_snapshot:snapshot});
 await rows(t,"prVersionUpdate",[v.id,value.version.label,JSON.stringify(scopeOf(value)),config.id]);
}
async function currentInput(t:Tx,pid:string,vid:string):Promise<Data>{
 // Worker already holds the Run. Configuration commits take project -> Run,
 // so this read must not reverse that order. READ COMMITTED plus the Run lock
 // orders adoption before (then invalidated) or after the configuration commit.
 const p=await project(t,pid),v=requireRow((await rows(t,"prVersionsRead",[pid])).find(v=>v.id===vid));
 return data({projectId:p.id,versionId:v.id,mainSourceVersionId:p.current_main_source_version_id,basisRevisionId:v.current_basis_revision_id,configurationRevisionId:v.current_configuration_revision_id});
}
/** Runs with the Worker's transaction, at dispatch and adoption. It never creates a Run. */
export async function assertProposalInput(t:Tx,input:Data):Promise<void>{
 if(input.proposalBinding===undefined)return;
 const b=data(input.proposalBinding);const actual=await currentInput(t,id(b.projectId),id(b.versionId));
 if(b.domain==='tender'){
  const v=requireRow((await rows(t,'prVersionsRead',[b.projectId])).find(v=>v.id===b.versionId)),config=data(data(v.configuration).version);
  const precise=data({projectId:actual.projectId,versionId:actual.versionId,mainSourceVersionId:actual.mainSourceVersionId,basisRevisionId:actual.basisRevisionId,domain:'tender',scope:{mode:config.scopeMode,lot:config.lot}});
  if(digest(precise)!==digest(b))throw new CloudError('INPUT_STALE');
 }else if(digest(actual)!==digest(b))throw new CloudError("INPUT_STALE");
}
/** Internal requirements boundary; never exposed as a public empty-confirm endpoint. */
export async function confirmRequirements(persistence:PersistencePort,scope:Scope,pid:string,vid:string,expected:string,requirementIds:readonly string[]):Promise<void>{
 if(!requirementIds.length||requirementIds.length>5000)throw new CloudError("CONFIGURATION_INCOMPLETE");
 await persistence.transaction(scope,"project.write",async t=>{
  const p=await project(t,pid,true);writable(p);cas(p,revision(expected));const v=await editableVersion(t,pid,vid);
  const current=await rows(t,"prRequirementsRead",[pid,vid]);
  if(current.length!==new Set(requirementIds).size||current.some(r=>!requirementIds.includes(r.id)||r.basis_revision_id!==v.current_basis_revision_id))throw new CloudError("INPUT_STALE");
  await rows(t,"prVersionStatus",[v.id,"requirements_confirmed"]);await audit(t,pid,vid,"requirements_confirmed",data({requirementRevisionIds:[...requirementIds],basisRevisionId:v.current_basis_revision_id}));
 });
}
async function changePreview(t:Tx,copy:Changes):Promise<Data>{
 const p=await project(t,id(copy.projectId)),versions=await rows(t,"prVersionsRead",[p.id]);writable(p);
 if(!["project","version","main","adoption"].includes(copy.kind))throw new CloudError("CONTRACT_INVALID");
 if(copy.kind==="main"&&p.basis_locked_at)throw new CloudError("SOURCE_LOCKED");
 const targets=copy.kind==="main"?versions:copy.versionId?versions.filter(v=>v.id===id(copy.versionId)):[];
 if(copy.versionId&&!targets.length)throw new CloudError("PROJECT_NOT_FOUND");
 for(const target of targets)if(target.status==="archived"||await first(t,"prFormalRead",[p.id,target.id]))throw new CloudError("PROJECT_READ_ONLY");
 const vector={project:p.rev,versions:Object.fromEntries(versions.map(v=>[v.id,v.rev]))};
 const basisChanged=copy.kind==="main"||copy.kind==="adoption"||copy.kind==="version"&&targets.some(v=>{
  const old=data(data(v.configuration).version),next=data(copy.value);
  return digest({mode:old.scopeMode,lot:old.lot})!==digest({mode:next.scopeMode,lot:next.lot});
 });
 const planningChanged=copy.kind==='version'&&targets.some(v=>{const old=data(data(v.configuration).version),next=data(copy.value);return digest({requirements:old.requirements,bidder:old.bidder,authorizedRepresentative:old.authorizedRepresentative})!==digest({requirements:next.requirements,bidder:next.bidder,authorizedRepresentative:next.authorizedRepresentative});});
 return data({change:copy,vector,changeHash:digest({change:copy,vector}),impact:copy.kind==="project"?"display":basisChanged?"basis":planningChanged?'planning':"format",affectedVersions:targets.map(v=>v.id),preservesHistory:true});
}
async function invalidate(t:Tx,pid:string,vid:string,kind:"basis"|"planning"|"format"){
 const runs=await rows(t,"prRunsRead",[pid,vid]);
 for(const r of runs){
  const steps=await executionRows(t,"exSteps",[r.id]);
  const affected=kind==="basis"?steps:steps.filter(s=>(kind==='planning'?['tender_plan','planning','writing','review','render','export','delivery']:['render','export','delivery']).includes(String(s.kind)));
  if(!affected.length)continue;
  for(const step of affected){await executionRows(t,"exUpdateStep",[step.id,"stale",null,step.current_attempt_id]);await executionRows(t,"exDispatch",[step.id,"paused",null]);}
  r.observed_state="stale";r.active_slot=false;r.control_reason="input_changed";await record(t,r as Run,"input_changed");
 }
}
export function createProposalService(persistence:PersistencePort,files:ReturnType<typeof createFileService>,members:(scope:Scope)=>Promise<readonly Member[]>,hooks:{boundary?(name:string):Promise<void>}={}){
 async function owners(scope:Scope,value:SetupConfiguration,includeProject=true){
  const list=await members(scope);if(!(includeProject?[value.project.ownerId,value.version.ownerId]:[value.version.ownerId]).every(owner=>list.some(m=>m.id===owner&&m.active===true)))throw new CloudError("FORBIDDEN");
 }
 const tx=<T>(scope:Scope,action:string,work:(t:Tx)=>Promise<T>)=>persistence.transaction(scope,action,work);
 async function mutate(scope:Scope,operation:string,raw:Command,work:(t:Tx,c:Command)=>Promise<Data>):Promise<Data>{
  assertScope(scope,"project.write");const c=command(raw),hash=digest({operation,expectedRevision:c.expectedRevision,payload:c.payload});
  return tx(scope,"project.write",async t=>{
   await rows(t,"prReceiptPrepare",[...scoped(scope),scope.actor.kind,scope.actor.id,operation,c.idempotencyKey,hash]);
   const receipt=requireRow(await first(t,"prReceiptLock",[operation,c.idempotencyKey]));
   if(receipt.request_hash!==hash)throw new CloudError("REVISION_CONFLICT");
   if(receipt.status==="succeeded")return data(receipt.result_ref);
   const result=await work(t,c);await hooks.boundary?.("before_commit");
   await rows(t,"prReceiptFinish",[receipt.id,JSON.stringify(result),id(result.projectId)]);return result;
  });
 }
 const api={
  members,
  async draft(scope:Scope,key="creation"){
   if(!/^[A-Za-z0-9_-]{1,100}$/.test(key))throw new CloudError("CONTRACT_INVALID");
   return tx(scope,"project.read",async t=>{const d=await first(t,"prDraftRead",[key]);return {revision:d?.rev??"0",status:d?.status??"active",value:d?.payload??null,submittedProjectId:d?.submitted_project_id??null};});
  },
  async saveDraft(scope:Scope,value:unknown,expected:string,key="creation"){
   const payload=configuration(value);revision(expected);if(!/^[A-Za-z0-9_-]{1,100}$/.test(key))throw new CloudError("CONTRACT_INVALID");
   return tx(scope,"project.write",async t=>{
    await fileInputs(t,payload);
    await rows(t,"prDraftPrepare",[...scoped(scope),scope.actor.kind,scope.actor.id,key]);const d=requireRow(await first(t,"prDraftLock",[key]));cas(d,expected);
    const saved=await first(t,"prDraftSave",[d.id,expected,JSON.stringify(payload)]);if(!saved)throw new CloudError("REVISION_CONFLICT");
    return {revision:saved.rev,status:saved.status,value:saved.payload};
   });
  },
  async abandonDraft(scope:Scope,expected:string,key="creation"){
   revision(expected);if(!/^[A-Za-z0-9_-]{1,100}$/.test(key))throw new CloudError("CONTRACT_INVALID");
   return tx(scope,"project.write",async t=>{const d=requireRow(await first(t,"prDraftLock",[key]));cas(d,expected);if(d.status!=="active")throw new CloudError("REVISION_CONFLICT");await rows(t,"prDraftFinish",[d.id,"abandoned",null]);return {status:"abandoned"};});
  },
  async create(scope:Scope,raw:Command){
   const c=command(raw),value=configuration(c.payload.configuration,true);if(Object.keys(c.payload).some(k=>!["configuration","draftKey"].includes(k)))throw new CloudError("CONTRACT_INVALID");await owners(scope,value);
   return mutate(scope,"project.create",c,async(t,c)=>{
    const key=typeof c.payload.draftKey==="string"?c.payload.draftKey:"creation",d=await first(t,"prDraftLock",[key]);
    if(!d||d.status!=="active"||d.rev!==c.expectedRevision||digest(d.payload)!==digest(value))throw new CloudError("REVISION_CONFLICT");
    await fileInputs(t,value);
    const p=await insert(t,"project",null,{name:value.project.name,business_number:value.project.number||'J-'+randomUUID().slice(0,8).toUpperCase(),status:"active",created_by_kind:scope.actor.kind,created_by_ref:scope.actor.id,owner_ref:scope.actor.kind==="user"?scope.actor.id:scope.requestedBy?.kind==="user"?scope.requestedBy.id:null,access_level:"workspace_inherit"});
    const pc=await insert(t,"projectConfiguration",p.id,{configuration:value.project});await rows(t,"prProjectUpdate",[p.id,p.name,p.business_number,pc.id]);
    const v=await insert(t,"version",p.id,{name:value.version.label,response_scope:scopeOf(value),status:"draft",display_version_no:1});
    const created:Row[]=[];for(const f of value.files.filter(f=>["main","attachment","clarification"].includes(f.purpose)))created.push(await addSource(t,p,f));
    const main=requireRow(created.find((_,i)=>value.files.filter(f=>["main","attachment","clarification"].includes(f.purpose))[i]?.purpose==="main"));
    await rows(t,"prProjectMain",[p.id,main.id]);const current=await project(t,p.id,true);
    await saveVersion(t,current,v,value);await basis(t,current,v,main.id,created.map(s=>s.id));
    await rows(t,"docDraftTransfer",[d.id,p.id,v.id,documentContextHash(p.id,v.id)]);
    await rows(t,"prDraftFinish",[d.id,"submitted",p.id]);await audit(t,p.id,v.id,"project_created",data({mainSourceVersionId:main.id}));
    return data({projectId:p.id,versionId:v.id});
   });
  },
  async list(scope:Scope,limit=50,offset=0){
   if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0)throw new CloudError("CONTRACT_INVALID");
   return tx(scope,"project.read",t=>rows(t,"prProjectsRead",[limit,offset]));
  },
  async overview(scope:Scope,pid:string){return tx(scope,"project.read",async t=>{
   const p=await project(t,pid),versions=await rows(t,"prVersionsRead",[p.id]),sources=await rows(t,"prSourcesRead",[p.id]);
   const adopted:Record<string,unknown>={};for(const v of versions)adopted[v.id]=v.current_basis_revision_id?await rows(t,"prBasisEntriesRead",[v.current_basis_revision_id]):[];
   return {project:p,versions,sources,adopted,relations:await rows(t,"prRelationsRead",[p.id]),changes:await rows(t,"prChangesRead",[p.id])};
  });},
  async newVersion(scope:Scope,raw:Command){
   const c=command(raw),value=configuration(c.payload.configuration,true);await owners(scope,value,false);
   return mutate(scope,"version.create",c,async(t,c)=>{
    const p=await project(t,id(c.payload.projectId),true);writable(p);cas(p,c.expectedRevision);
    const all=await rows(t,"prVersionsRead",[p.id]);const number=all.reduce((n,v)=>Math.max(n,Number(v.display_version_no??0)),0)+1;
    await versionFiles(t,p,value);
    const v=await insert(t,"version",p.id,{name:value.version.label,response_scope:scopeOf(value),status:"draft",display_version_no:number});
    await saveVersion(t,p,v,value);await basis(t,p,v,String(p.current_main_source_version_id),[]);await rows(t,"prProjectTouch",[p.id]);await audit(t,p.id,v.id,"version_created",data({number}));
    return data({projectId:p.id,versionId:v.id});
   });
  },
  async addSource(scope:Scope,raw:Command){return mutate(scope,"source.add",raw,async(t,c)=>{
   const p=await project(t,id(c.payload.projectId),true);writable(p);cas(p,c.expectedRevision);
   const setup=configuration({...emptySetup(),files:[c.payload.source]});const f=setup.files[0]!;if(f.purpose==="main")throw new CloudError("SOURCE_LOCKED");
   const sv=await addSource(t,p,f);const relation=c.payload.relation;
   if(relation){const r=data(relation);await insert(t,"relation",p.id,{from_source_version_id:sv.id,to_source_version_id:id(r.targetSourceVersionId),relation:String(r.kind)});}
   await rows(t,"prProjectTouch",[p.id]);await audit(t,p.id,null,"source_added",data({sourceVersionId:sv.id,purpose:f.purpose}));
   return data({projectId:p.id,sourceVersionId:sv.id});
  });},
  async preview(scope:Scope,change:Changes){
   const copy=data(change) as unknown as Changes;
   return tx(scope,"project.read",t=>changePreview(t,copy));
  },
  async commit(scope:Scope,raw:Command){
   const c=command(raw),preview=data(c.payload.preview),change=data(preview.change) as unknown as Changes;
   return mutate(scope,"change.commit",c,async(t)=>{
    // Workers hold their Run before validating a project. Configuration changes
    // must acquire the same order before invalidate touches those Runs.
    if(change.kind!=="project"){const targets=change.versionId?[{id:id(change.versionId)}]:await rows(t,"prVersionsRead",[id(change.projectId)]);for(const target of targets)await rows(t,"prRunsRead",[id(change.projectId),target.id]);}
    const p=await project(t,id(change.projectId),true);writable(p);const versions=await rows(t,"prVersionsRead",[p.id]);
    if(digest(await changePreview(t,change))!==digest(preview))throw new CloudError("REVISION_CONFLICT");
    const vector={project:p.rev,versions:Object.fromEntries(versions.map(v=>[v.id,v.rev]))};if(digest(vector)!==digest(preview.vector))throw new CloudError("REVISION_CONFLICT");
    if(change.kind==="project"){
     const settings=configuration({...emptySetup(),project:change.value}).project;
     if(!settings.name.trim())throw new CloudError("CONFIGURATION_INCOMPLETE");
     const membersNow=await members(scope);if(!membersNow.some(m=>m.id===settings.ownerId&&m.active))throw new CloudError("FORBIDDEN");
     const cfg=await insert(t,"projectConfiguration",p.id,{configuration:settings});await rows(t,"prProjectUpdate",[p.id,settings.name,settings.number||p.business_number,cfg.id]);
    }else if(change.kind==="version"){
     const v=await editableVersion(t,p.id,id(change.versionId));const current=data(v.configuration),value=configuration({...emptySetup(),project:p.configuration,version:change.value,files:change.files??current.files});
     await versionFiles(t,p,value);
     if(!value.version.label.trim()||!value.version.documentName.trim()||(value.version.scopeMode!=="all"&&!value.version.lot.trim()))throw new CloudError("CONFIGURATION_INCOMPLETE");
     await owners(scope,value,false);await saveVersion(t,p,v,value);
     if(preview.impact==="basis"){
      const entries=await rows(t,"prBasisEntriesRead",[v.current_basis_revision_id]);await basis(t,p,{...v,response_scope:scopeOf(value)},String(p.current_main_source_version_id),entries.map(e=>String(e.source_version_id)));
     }
    }else if(change.kind==="main"){
     if(p.basis_locked_at)throw new CloudError("SOURCE_LOCKED");
     for(const v of versions)await editableVersion(t,p.id,v.id);
     const f=configuration({...emptySetup(),files:[{...change.value,purpose:"main"}]}).files[0]!;
     const sources=await rows(t,"prSourcesRead",[p.id]);const mainSource=sources.find(s=>s.purpose==="main");const sv=await addSource(t,p,f,mainSource?{...mainSource,id:mainSource.id}:undefined);
     await rows(t,"prProjectMain",[p.id,sv.id]);
     for(const v of versions){
      const entries=await rows(t,"prBasisEntriesRead",[v.current_basis_revision_id]),old=data(v.configuration);
      const files=(old.files as unknown as SourceInput[]).filter(f=>f.purpose!=="main");
      const setup=configuration({...emptySetup(),project:p.configuration,version:old.version,files:[{...f,displayName:String((await confirmed(t,f.fileVersionId)).display_name)},...files]});
      await saveVersion(t,p,v,setup,false);await basis(t,p,v,sv.id,entries.filter(e=>e.adoption_role!=="main").map(e=>String(e.source_version_id)));
     }
    }else{
     const v=await editableVersion(t,p.id,id(change.versionId)),ids=change.value.sourceVersionIds;
     if(!Array.isArray(ids)||ids.length>15)throw new CloudError("CONTRACT_INVALID");
     await basis(t,p,v,String(p.current_main_source_version_id),ids.map(id));
    }
    if(preview.impact!=="display")for(const vid of preview.affectedVersions as string[])await invalidate(t,p.id,vid,preview.impact==="basis"?"basis":preview.impact==='planning'?'planning':"format");
    await audit(t,p.id,change.versionId??null,"change_committed",preview);return data({projectId:p.id,affectedVersions:preview.affectedVersions});
   });
  },
  async inputBinding(scope:Scope,pid:string,vid:string){return tx(scope,"project.read",t=>currentInput(t,pid,vid));},
  async readFile(scope:Scope,fileId:string,context:{draftKey?:string;projectId?:string}){
   await tx(scope,"project.read",async t=>{
    const f=await confirmed(t,fileId,false);let authorized=false;
    if(context.draftKey){const d=await first(t,"prDraftRead",[context.draftKey]);authorized=!!d&&configuration(d.payload).files.some(x=>x.fileVersionId===f.id);}
    else if(context.projectId){await project(t,context.projectId);const sources=await rows(t,"prSourcesRead",[context.projectId]),versions=await rows(t,"prVersionsRead",[context.projectId]);
     authorized=sources.some(s=>s.file_version_id===f.id)||versions.some(v=>Array.isArray(data(v.configuration).files)&&(data(v.configuration).files as Data[]).some(x=>x.fileVersionId===f.id));
    }else authorized=f.actor_kind===scope.actor.kind&&f.actor_ref===scope.actor.id;
    if(!authorized)throw new CloudError("FILE_NOT_FOUND");
   });return files.read(scope,id(fileId));
  },
 };
 return Object.freeze(api);
}
