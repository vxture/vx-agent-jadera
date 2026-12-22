import {randomUUID} from 'node:crypto';
import type {PersistencePort,TransactionContext} from '../ports.js';
import {assertScope,type Scope} from '../scope.js';
import {CloudError} from '../errors.js';
import {data,digest,type Data} from '../execution/contracts.js';
import {id} from './contracts.js';
import {tenderCommand} from '../tender/service.js';
import {queryStatement} from '../persistence/session.js';
import {createDocumentService} from '../documents/service.js';
import {formatOf,verifyReadable} from '../documents/content.js';
import type {createFileService} from '../files/service.js';
import type {QueryResultRow} from 'pg';

type Row=QueryResultRow&{id:string;rev:string};
const rows=async(t:TransactionContext,k:string,args:unknown[]) => (await queryStatement<Row>(t,k,args)).rows;
const first=async(t:TransactionContext,k:string,args:unknown[]) => (await rows(t,k,args))[0];
const required=(row:Row|undefined)=>{if(!row)throw new CloudError('PROJECT_NOT_FOUND');return row;};
const own=(s:Scope)=>({tenant_id:s.tenantId,workspace_id:s.workspaceId,product_id:s.productId,org_id:s.orgId??null});

/** Prepared resources are revision-scoped data, not inserted/exported body blocks. */
export function createChapterResourceService(persistence:PersistencePort,files:ReturnType<typeof createFileService>){
 const documents=createDocumentService(persistence,files);
 return Object.freeze({
  async prepare(scope:Scope,projectId:string,versionId:string,raw:unknown){
   assertScope(scope,'project.write');assertScope(scope,'file.read');
   const pid=id(projectId),vid=id(versionId),cmd=tenderCommand(raw),p=cmd.payload;
   if(Object.keys(p).sort((a,b)=>a.localeCompare(b,'en')).join()!=='altText,caption,chapterRevisionId,fileVersionId,resourceKey'||
    typeof p.resourceKey!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(p.resourceKey)||
    typeof p.caption!=='string'||p.caption.length>500||typeof p.altText!=='string'||p.altText.length>2000||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(p.caption+p.altText))throw new CloudError('CONTRACT_INVALID');
   const revisionId=id(p.chapterRevisionId),fileId=id(p.fileVersionId);
   // The existing document service proves the project/version relation; an OSS
   // identifier, a workspace-wide upload or another project's file is insufficient.
   await documents.meta(scope,fileId,{projectId:pid,versionId:vid});
   const file=await files.read(scope,fileId);
   if(formatOf(file.name)!=='image'||file.size>20*1024*1024)throw new CloudError('DOCUMENT_FORMAT_INVALID');
   verifyReadable(file.name,file.verifiedBytes);
   const requestHash=digest({pid,vid,expectedRevision:cmd.expectedRevision,payload:p}),operation='chapter.resource.prepare';
   return persistence.transaction(scope,'project.write',async t=>{
    await rows(t,'prReceiptPrepare',[scope.tenantId,scope.workspaceId,scope.productId,scope.actor.kind,scope.actor.id,operation,cmd.idempotencyKey,requestHash]);
    const receipt=required(await first(t,'prReceiptLock',[operation,cmd.idempotencyKey]));
    if(receipt.request_hash!==requestHash||receipt.project_id&&receipt.project_id!==pid)throw new CloudError('REVISION_CONFLICT');
    if(receipt.status==='succeeded')return data(receipt.result_ref);
    const project=required(await first(t,'prProjectLock',[pid])),version=required(await first(t,'prVersionLock',[pid,vid]));
    if(project.status==='archived'||project.deleted_at||version.status==='archived'||await first(t,'prFormalRead',[pid,vid]))throw new CloudError('PROJECT_READ_ONLY');
    // Historical document browsing is project-wide. Preparing a NEW chapter
    // resource needs a current version binding, or a shared project source.
    const listed=(data(version.configuration).files as Data[]).some(f=>f.fileVersionId===fileId);
    if(!listed&&!(await rows(t,'prSourcesRead',[pid])).some(s=>s.file_version_id===fileId)&&!await first(t,'prResourceFileBinding',[pid,vid,fileId]))throw new CloudError('FILE_NOT_FOUND');
    const chapter=required(await first(t,'prResourceChapter',[pid,vid,revisionId]));
    if(chapter.rev!==cmd.expectedRevision||chapter.current_revision_id!==revisionId)throw new CloudError('REVISION_CONFLICT');
    let resource=await first(t,'prResourceByKey',[pid,vid,revisionId,p.resourceKey]);
    if(resource&&(resource.file_version_id!==fileId||resource.sha256!==file.sha256||resource.caption!==p.caption||resource.alt_text!==p.altText))throw new CloudError('REVISION_CONFLICT');
    if(!resource)resource=required(await first(t,'prInsert_chapterResource',[JSON.stringify({id:randomUUID(),...own(scope),project_id:pid,compilation_version_id:vid,chapter_id:chapter.id,chapter_revision_id:revisionId,file_version_id:fileId,resource_key:p.resourceKey,resource_kind:'image',usage:'prepared',caption:p.caption,alt_text:p.altText,sha256:file.sha256,byte_size:String(file.size),actor_kind:scope.actor.kind,actor_ref:scope.actor.id})]));
    const result:Data={resourceId:resource.id,chapterId:chapter.id,chapterRevisionId:revisionId,fileVersionId:fileId,usage:'prepared',sha256:file.sha256};
    await rows(t,'prReceiptFinish',[receipt.id,JSON.stringify(result),pid]);return data(result);
   });
  },
  async read(scope:Scope,projectId:string,versionId:string,chapterRevisionId:string){
   assertScope(scope,'project.read');assertScope(scope,'file.read');
   const pid=id(projectId),vid=id(versionId),revisionId=id(chapterRevisionId);
   return persistence.transaction(scope,'project.read',async t=>{
    required(await first(t,'prProjectRead',[pid]));
    const versions=await rows(t,'prVersionsRead',[pid]);required(versions.find(v=>v.id===vid));
    return rows(t,'prResourcesRead',[pid,vid,revisionId]);
   });
  },
 });
}
