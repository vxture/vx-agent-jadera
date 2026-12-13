import {randomUUID,createHash} from 'node:crypto';
import type {QueryResultRow} from 'pg';
import {CloudError} from '../errors.js';
import {assertScope,type Scope} from '../scope.js';
import type {PersistencePort,TransactionContext} from '../ports.js';
import {queryStatement} from '../persistence/session.js';
import {id,revision,configuration} from '../proposals/contracts.js';
import {data,digest} from '../execution/contracts.js';
import type {createFileService} from '../files/service.js';
import {bytesContent} from '../objects/integrity.js';
import {formatOf,contentHeaders,utf8,verifyReadable} from './content.js';
type Row=QueryResultRow;
export type FileContext={projectId?:string;versionId?:string;draftKey?:string;historyItemId?:string};
const rows=async(t:TransactionContext,k:string,a:readonly unknown[]=[]) => (await queryStatement<Row>(t,k,a)).rows;
const first=async(t:TransactionContext,k:string,a:readonly unknown[]=[]) => (await rows(t,k,a))[0];
const required=(v:Row|undefined):Row=>{if(!v)throw new CloudError('FILE_NOT_FOUND');return v;};
const common=(s:Scope)=>({tenant_id:s.tenantId,workspace_id:s.workspaceId,product_id:s.productId,org_id:s.orgId??null,actor_kind:s.actor.kind,actor_ref:s.actor.id});
async function insert(t:TransactionContext,k:string,value:object){return required(await first(t,'docInsert_'+k,[JSON.stringify({id:randomUUID(),...common(t.scope),...value})]));}
export const documentContextHash=(projectId:string,versionId:string|null)=>digest({projectId,versionId});
/** Same relation check for metadata, content, download and every edit/receipt. */
export async function authorizeDocument(t:TransactionContext,fileId:string,context:FileContext,write=false){
 assertScope(t.scope,'file.read');const f=required(await first(t,'prFileRead',[id(fileId)]));
 if(context.historyItemId){
  if(context.projectId||context.versionId||context.draftKey)throw new CloudError('FILE_NOT_FOUND');
  required(await first(t,'mgFile',[id(context.historyItemId),f.id]));
  if(write)throw new CloudError('DOCUMENT_READ_ONLY');
  return {f,binding:undefined,p:undefined,v:undefined,d:undefined,editable:false,locked:true,historical:true,contextHash:digest({historyItemId:context.historyItemId,fileId})};
 }
 let binding:Row|undefined,p:Row|undefined,v:Row|undefined,d:Row|undefined,listed=false,historical=false;
 if(context.projectId&&context.draftKey||!context.projectId&&!context.draftKey)throw new CloudError('FILE_NOT_FOUND');
 if(context.projectId){
  p=required(await first(t,write?'prProjectLock':'prProjectRead',[id(context.projectId)]));
  const versions=await rows(t,'prVersionsRead',[p.id]);
  binding=await first(t,'docProjectBinding',[p.id,context.versionId?id(context.versionId):null,f.id]);
  const includes=(row:Row)=>Array.isArray(data(row.configuration).files)&&(data(row.configuration).files as Row[]).some(x=>x.fileVersionId===f.id);
  v=versions.find(row=>context.versionId?row.id===id(context.versionId):binding?row.id===binding.compilation_version_id:includes(row));
  if(context.versionId&&!v)throw new CloudError('FILE_NOT_FOUND');
  listed=!!await first(t,'docDeliveryBinding',[p.id,context.versionId?id(context.versionId):null,f.id])||(await rows(t,'prSourcesRead',[p.id])).some(s=>s.file_version_id===f.id)||!!v&&includes(v)||!!binding;
  if(!listed){historical=(await rows(t,'prFileBindings',[f.id])).some(b=>b.project_id===p!.id);listed=historical;}
 }else{
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(context.draftKey!))throw new CloudError('CONTRACT_INVALID');
  d=required(await first(t,'prDraftRead',[context.draftKey]));
  binding=await first(t,'docBindingRead',[digest({draftId:d.id}),f.id]);
  listed=configuration(d.payload).files.some(x=>x.fileVersionId===f.id)||!!binding;
 }
 if(!listed)throw new CloudError('FILE_NOT_FOUND');
 const locked=!!p&&(p.status==='archived'||p.deleted_at)||!!v&&(v.status==='archived'||!!await first(t,'prFormalRead',[p!.id,v.id]))||!!d&&d.status!=='active';
 const editable=f.origin==='internal'&&!locked&&!historical&&(!binding||binding.current_file_id===f.id&&binding.asset_status!=='archived')&&t.scope.allowedActions.includes('document.edit');
 if(write&&!editable)throw new CloudError('DOCUMENT_READ_ONLY');
 return {f,binding,p,v,d,editable,locked,historical,contextHash:p?documentContextHash(String(p.id),v?String(v.id):null):digest({draftId:d!.id})};
}
export function createDocumentService(persistence:PersistencePort,files:ReturnType<typeof createFileService>,hooks:{boundary?(name:string):Promise<void>}={}){
 const tx=<T>(s:Scope,write:boolean,work:(t:TransactionContext)=>Promise<T>)=>persistence.transaction(s,write?'document.edit':'document.view',work);
 const info=(s:Scope,f:string,c:FileContext,write=false)=>tx(s,write,t=>authorizeDocument(t,f,c,write));
 async function register(s:Scope,fileId:string,context:FileContext){
  return tx(s,true,async t=>{
   let a=await authorizeDocument(t,fileId,context,true);
   await rows(t,'docContextLock',[digest({scope:common(s),context:a.contextHash,fileId})]);
   a=await authorizeDocument(t,fileId,context,true);if(a.binding)return a.binding;
   const configFiles=a.d?configuration(a.d.payload).files:a.v?(data(a.v.configuration).files as Row[]):[];
   const asset=await insert(t,'asset',{kind:configFiles.some(f=>f.fileVersionId===fileId&&f.purpose==='template')?'template':'enterprise_material',status:'active'});
   const version=await insert(t,'version',{asset_id:asset.id,file_version_id:fileId,metadata:{}});
   await rows(t,'docAssetCurrent',[asset.id,version.id,'0']);
   await insert(t,'binding',{asset_id:asset.id,initial_file_version_id:fileId,context_hash:a.contextHash,project_id:a.p?.id??null,compilation_version_id:a.v?.id??null,draft_id:a.d?.id??null});
   return required(await first(t,'docBindingRead',[a.contextHash,fileId]));
  });
 }
 async function meta(s:Scope,fileId:string,context:FileContext){
  const a=await info(s,fileId,context),format=formatOf(String(a.f.display_name)),size=Number(a.f.size),editable=a.editable&&['markdown','text','office'].includes(format)&&(!(a.d&&format==='office'))&&size<=(format==='office'?64:2)*1024*1024;
  const textTooLarge=['markdown','text'].includes(format)&&size>8*1024*1024,readable=format!=='unsupported'&&size>0&&!textTooLarge;
  const readReason=size===0?'文件内容为空，可下载原件核对':textTooLarge?'文本超过8MiB在线浏览范围，请下载原件':format==='unsupported'?'此格式暂不支持在线浏览，请下载原件':'';
  return {fileVersionId:fileId,name:String(a.f.display_name),size,sha256:String(a.f.sha256),format,readable,readReason,editable,reason:editable?'':a.f.origin==='external'?'外部来源原件，仅可浏览':a.d&&format==='office'?'创建项目后可编辑内部Office文件':a.historical||a.binding&&a.binding.current_file_id!==fileId?'历史修订，仅可浏览':size>2*1024*1024&&['markdown','text'].includes(format)?'超过在线编辑大小范围':'此文件仅可浏览',assetId:a.binding?.asset_id??null,assetRevision:a.binding?.asset_revision??null,currentFileVersionId:a.binding?.current_file_id??fileId,versions:a.binding?await tx(s,false,t=>rows(t,'docVersionsRead',[a.binding!.asset_id])):[]};
 }
 return Object.freeze({meta,register,
  async copyDelivery(s:Scope,fileId:string,c:FileContext,key:string){
   assertScope(s,'document.edit');if(!c.projectId||!c.versionId||c.draftKey||typeof key!=='string'||!/^[A-Za-z0-9._:-]{1,100}$/.test(key))throw new CloudError('CONTRACT_INVALID');
   const source=await info(s,fileId,c);if(source.f.origin!=='generated'||source.locked||!String(source.f.display_name).endsWith('.docx'))throw new CloudError('DOCUMENT_READ_ONLY');
   const h=digest({scope:common(s),fileId,context:c,key}),copyId=h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32),original=await files.read(s,fileId),bytes=original.verifiedBytes;
   const prepared=await files.prepare(s,{id:copyId,name:String(source.f.display_name).replace(/\.docx$/,'（编辑副本，待重新核验）.docx'),mime:original.mime,sha256:original.sha256,size:original.size,purpose:'asset',origin:'internal'});if(prepared.status!=='confirmed'){await files.upload(s,copyId,bytesContent(bytes));await files.confirm(s,copyId);}
   return tx(s,true,async t=>{await rows(t,'prProjectLock',[c.projectId]);await rows(t,'prVersionLock',[c.projectId,c.versionId]);const a=await authorizeDocument(t,fileId,c);if(a.locked)throw new CloudError('DOCUMENT_READ_ONLY');await rows(t,'docContextLock',[digest({scope:common(s),copyId})]);const old=await first(t,'docProjectBinding',[c.projectId,c.versionId,copyId]);if(old)return {fileVersionId:copyId,assetId:old.asset_id,revalidated:false};const asset=await insert(t,'asset',{kind:'enterprise_material',status:'active'}),version=await insert(t,'version',{asset_id:asset.id,file_version_id:copyId,metadata:{deliveryCopy:{sourceFileVersionId:fileId,sourceHash:original.sha256,revalidated:false}}});await rows(t,'docAssetCurrent',[asset.id,version.id,'0']);await insert(t,'binding',{asset_id:asset.id,initial_file_version_id:copyId,context_hash:a.contextHash,project_id:c.projectId,compilation_version_id:c.versionId,draft_id:null});return {fileVersionId:copyId,assetId:asset.id,revalidated:false};});
  },
  async download(s:Scope,fileId:string,c:FileContext){await info(s,fileId,c);return files.read(s,id(fileId));},
  async content(s:Scope,fileId:string,c:FileContext){await info(s,fileId,c);const f=await files.read(s,id(fileId));const bytes=f.verifiedBytes;verifyReadable(f.name,bytes);return {...f,bytes,headers:contentHeaders(f.name,f.sha256)};},
  async saveText(s:Scope,assetId:string,c:FileContext,raw:{baseFileVersionId:string;expectedRevision:string;idempotencyKey:string;text:string}){
   id(assetId);id(raw.baseFileVersionId);revision(raw.expectedRevision);
   if(typeof raw.text!=='string'||typeof raw.idempotencyKey!=='string'||!/^[A-Za-z0-9._:-]{1,200}$/.test(raw.idempotencyKey))throw new CloudError('CONTRACT_INVALID');
   const bytes=new TextEncoder().encode(raw.text);if(bytes.length>2*1024*1024||utf8(bytes)!==raw.text)throw new CloudError('DOCUMENT_FORMAT_INVALID');
   const hash=createHash('sha256').update(bytes).digest('hex'),requestHash=digest({...raw,text:hash,context:c,assetId});
   const operation=await tx(s,true,async t=>{
    const old=await first(t,'docOperationRead',['text_save',raw.idempotencyKey]);
    if(old){if(old.request_hash!==requestHash)throw new CloudError('REVISION_CONFLICT');return old;}
    const a=await authorizeDocument(t,raw.baseFileVersionId,c,true),b=required(await first(t,'docBindingId',[assetId]));
    if(a.binding?.id!==b.id||!['markdown','text'].includes(formatOf(String(a.f.display_name)))||b.current_file_id!==raw.baseFileVersionId||b.asset_revision!==raw.expectedRevision)throw new CloudError('REVISION_CONFLICT');
    return insert(t,'operation',{binding_id:b.id,office_session_id:null,kind:'text_save',idempotency_key:raw.idempotencyKey,request_hash:requestHash,base_file_version_id:raw.baseFileVersionId,expected_revision:raw.expectedRevision,candidate_file_version_id:null});
   });
   if(['succeeded','conflict'].includes(String(operation.status)))return {status:operation.status,fileVersionId:operation.candidate_file_version_id,assetVersionId:operation.asset_version_id};
   const original=await info(s,raw.baseFileVersionId,c);
   await files.prepare(s,{id:operation.id,name:String(original.f.display_name),mime:formatOf(String(original.f.display_name))==='markdown'?'text/markdown':'text/plain',sha256:hash,size:bytes.length,purpose:'asset',origin:'internal'});
   // A previous response may have been lost after confirmation. Never overwrite.
   try{await files.read(s,operation.id);}catch(e){if(!(e instanceof CloudError)||e.code!=='FILE_NOT_FOUND')throw e;await files.upload(s,operation.id,bytesContent(bytes));await files.confirm(s,operation.id);}
   await hooks.boundary?.('candidate_confirmed');
   return tx(s,true,async t=>{
    const op=required(await first(t,'docOperationRead',['text_save',raw.idempotencyKey]));
    if(['succeeded','conflict'].includes(String(op.status)))return {status:op.status,fileVersionId:op.candidate_file_version_id,assetVersionId:op.asset_version_id};
    let a;try{a=await authorizeDocument(t,raw.baseFileVersionId,c,true);}catch(e){if(!(e instanceof CloudError)||!['DOCUMENT_READ_ONLY','FILE_NOT_FOUND'].includes(e.code))throw e;}
    const b=required(await first(t,'docBindingId',[assetId]));
    const matches=!!a&&a.binding?.id===b.id&&b.current_file_id===raw.baseFileVersionId&&b.asset_revision===raw.expectedRevision;
    const av=matches?await insert(t,'version',{asset_id:assetId,file_version_id:op.id,metadata:{operationId:op.id}}):null;
    if(av&&!await first(t,'docAssetCurrent',[assetId,av.id,raw.expectedRevision]))throw new CloudError('REVISION_CONFLICT');
    await rows(t,'docOperationCandidate',[op.id,matches?'succeeded':'conflict',matches?null:'INPUT_STALE',av?.id??null]);
    return {status:matches?'succeeded':'conflict',fileVersionId:op.id,assetVersionId:av?.id??null};
   });
  },
 });
}
