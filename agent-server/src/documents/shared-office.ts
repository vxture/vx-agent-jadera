import {randomUUID,createHash} from 'node:crypto';
import type {QueryResultRow} from 'pg';
import {CloudError} from '../errors.js';
import {assertScope,type Scope} from '../scope.js';
import type {PersistencePort,TransactionContext} from '../ports.js';
import {queryStatement} from '../persistence/session.js';
import type {createFileService} from '../files/service.js';
import {bytesContent} from '../objects/integrity.js';
import {id} from '../proposals/contracts.js';
import {digest,type Provider,type Registry} from '../execution/contracts.js';
import {createExecutionRepository} from '../execution/repository.js';
import {createExecutionWorker,type WorkerOptions} from '../execution/worker.js';
import {createExecutionArtifactStore} from '../execution/artifacts.js';
import {authorizeDocument,createDocumentService,type FileContext} from './service.js';
import {verifyOffice} from './format.js';
import {createDocumentResourceGrants} from './resource-grant.js';
import type {createSharedOfficeClient,SharedOfficeSession,SharedOfficeInput} from '../capabilities/documents.js';
import type {createDocumentEventVerifier,DocumentEvent} from '../capabilities/document-events.js';

type Row=QueryResultRow;
const rows=async(t:TransactionContext,k:string,a:readonly unknown[]=[]) => (await queryStatement<Row>(t,k,a)).rows;
const first=async(t:TransactionContext,k:string,a:readonly unknown[]=[]) => (await rows(t,k,a))[0];
const required=(v:Row|undefined):Row=>{if(!v)throw new CloudError('FILE_NOT_FOUND');return v;};
const sha=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
const stable=(v:unknown)=>{const h=digest(v);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);};
const saveKind=(sid:string)=>'sdo_'+sha(sid).slice(0,28);
const registryFor=(sid:string):Registry=>({[saveKind(sid)]:{version:'1',validatorVersion:'1',verify:v=>v.durable===true&&typeof v.fileVersionId==='string'}});
type Configuration={token:string;input:SharedOfficeInput;remote:SharedOfficeSession};

/** Product-owned persistence consumes push events; no remote read/renew polling. */
export function createSharedOfficeWorkspace(options:{persistence:PersistencePort;files:ReturnType<typeof createFileService>;office:ReturnType<typeof createSharedOfficeClient>;events:ReturnType<typeof createDocumentEventVerifier>;grants:ReturnType<typeof createDocumentResourceGrants>;origin:string;channel:'stable'|'beta'|'canary';authority:(ref:string)=>Promise<{scope:Scope;token():Promise<string>}>;worker?:WorkerOptions;now?:()=>number;boundary?:(phase:string,id:string)=>Promise<void>}){
 const {persistence,files,office,events,grants}=options,now=options.now??Date.now,documents=createDocumentService(persistence,files),store=createExecutionArtifactStore(files);
 const tx=<T>(s:Scope,write:boolean,fn:(t:TransactionContext)=>Promise<T>)=>persistence.transaction(s,write?'document.edit':'document.view',fn);
 const insert=async(t:TransactionContext,k:string,value:object)=>{const s=t.scope;return required(await first(t,'docInsert_'+k,[JSON.stringify({id:randomUUID(),tenant_id:s.tenantId,workspace_id:s.workspaceId,product_id:s.productId,org_id:s.orgId??null,actor_kind:s.actor.kind,actor_ref:s.actor.id,...value})]));};
 async function load(s:Scope,fileId:string){const file=await files.read(s,id(fileId));if(Number(file.size)>131072)throw new CloudError('FILE_INTEGRITY_FAILED');return file.verifiedBytes;}
 async function savePrivate(s:Scope,fileId:string,bytes:Uint8Array){const prepared=await files.prepare(s,{id:fileId,name:'document-session.bin',mime:'application/octet-stream',sha256:sha(bytes),size:bytes.length,purpose:'generated',origin:'generated'});if(prepared.status!=='confirmed'){await files.upload(s,fileId,bytesContent(bytes));await files.confirm(s,fileId);}}
 async function configuration(s:Scope,row:Row){return grants.openConfiguration(row.id,await load(s,String(row.editor_config_ref))) as unknown as Configuration;}
 async function session(s:Scope,sid:string){return tx(s,false,t=>first(t,'docSessionRead',[id(sid)]).then(required));}
 async function binding(token:string){const grant=grants.open(token),scope=await grants.scope(grant),row=await session(scope,grant.sessionId);
  if(row.credential_ref!=='shared-documents-v1'||row.file_version_id!==grant.fileId||row.acl_hash!==grant.acl||row.fetch_digest!==sha(token)||row.actor_ref!==grant.userId||row.actor_kind!=='user'||row.mode!==grant.mode||row.project_id!==(grant.context.projectId??null)||row.compilation_version_id!==(grant.context.versionId??null)||row.expires_at.getTime()!==grant.expiresAt)throw new CloudError('FORBIDDEN');
  return {grant,scope,row};
 }
 const deadline=(row:Row)=>new Date(Math.min(row.expires_at.getTime(),now()+900000));
 const api={
  async create(s:Scope,ref:string,fileId:string,context:FileContext,mode:'view'|'edit',key:string){
   assertScope(s,mode==='edit'?'document.edit':'document.view');if(!['view','edit'].includes(mode)||!/^[A-Za-z0-9._:-]{1,100}$/.test(key))throw new CloudError('CONTRACT_INVALID');
   let a=await tx(s,mode==='edit',t=>authorizeDocument(t,id(fileId),context,mode==='edit'));const fileType=String(a.f.display_name).split('.').at(-1)?.toLowerCase();if(!['docx','xlsx','pptx'].includes(fileType??''))throw new CloudError('DOCUMENT_FORMAT_INVALID');verifyOffice((await documents.content(s,fileId,context)).bytes,fileType!);
   if(mode==='edit'){if(a.d)throw new CloudError('DOCUMENT_READ_ONLY');await documents.register(s,fileId,context);a=await tx(s,true,t=>authorizeDocument(t,fileId,context,true));}
   const intent='shared-office:'+key,requestHash=digest({fileId,context,mode}),previous=await tx(s,false,t=>first(t,'docSessionIntent',[intent]));
   if(previous){if(previous.acl_hash!==digest({requestHash,hash:a.f.sha256,authz:s.authzRevision}))throw new CloudError('REVISION_CONFLICT');return api.read(s,previous.id);}
   const sid=randomUUID(),configFile=randomUUID(),acl=digest({requestHash,hash:a.f.sha256,authz:s.authzRevision}),token=grants.issue(s,{sessionId:sid,fileId,hash:String(a.f.sha256),acl,context,mode,channel:options.channel}),grant=grants.open(token);
   await tx(s,mode==='edit',async t=>{const auth=await authorizeDocument(t,fileId,context,mode==='edit');if(auth.f.sha256!==grant.hash)throw new CloudError('INPUT_STALE');let fence='0';if(mode==='edit'){const b=required(await first(t,'docBindingId',[auth.binding!.asset_id])),lease=await first(t,'docEditAcquire',[b.id,sid,new Date(Math.min(grant.expiresAt,now()+900000))]);if(!lease)throw new CloudError('DOCUMENT_SESSION_BUSY');fence=lease.edit_fence;}
    await insert(t,'session',{id:sid,file_version_id:fileId,mode,provider_session_ref:intent,expires_at:new Date(grant.expiresAt).toISOString(),expected_revision:auth.binding?.asset_revision??'0',status:'open',project_id:auth.p?.id??null,compilation_version_id:auth.v?.id??null,draft_id:auth.d?.id??null,binding_id:auth.binding?.id??null,credential_ref:'shared-documents-v1',acl_hash:acl,fetch_digest:sha(token),editor_config_ref:configFile,edit_fence:fence});
   });
   const input:SharedOfficeInput={resourceId:'jadera-'+sid,version:fileId,title:String(a.f.display_name),fileType:fileType as SharedOfficeInput['fileType'],mode,downloadUrl:options.origin+'/api/jadera/editor-content/'+token,saveCallbackUrl:options.origin+'/api/jadera/document-events/'+token,permissions:{download:true,print:true,copy:true,comment:mode==='edit',review:mode==='edit'}};
   try{const authority=await options.authority(ref),remote=await office.create(await authority.token(),input);await savePrivate(await grants.scope(grant,'configuration'),configFile,grants.sealConfiguration(sid,{token,input,remote}));await tx(s,false,t=>rows(t,'docSessionReady',[sid,remote.sessionId,new Date(Math.min(grant.expiresAt,now()+900000)),new Date(grant.expiresAt),new Date(grant.expiresAt)]));}
   catch(e){if(e instanceof CloudError&&['AUTH_EXPIRED','DEPENDENCY_UNAVAILABLE'].includes(e.code))throw e;throw new CloudError('DOCUMENT_SESSION_UNKNOWN');}
   return api.read(s,sid);
  },
  async read(s:Scope,sid:string){assertScope(s,'document.view');const row=await session(s,sid);if(row.credential_ref!=='shared-documents-v1')throw new CloudError('DOCUMENT_SESSION_UNKNOWN');const operations=await tx(s,false,t=>rows(t,'docSessionOperations',[sid]));
   const expired=row.expires_at.getTime()<=now(),phase=expired?'expired':row.status==='failed'?'failed':row.status==='closed'?'closed':!row.remote_session_id?'unknown':row.closing_at?'saving':'active';
   const config=row.remote_session_id?await configuration(s,row):null;return {transport:'push' as const,sessionId:sid,mode:row.mode,status:expired&&row.status==='open'?'expired':row.status,phase,leaseExpiresAt:row.lease_expires_at,editDeadline:row.expires_at,expiresAt:row.expires_at,renewAfterSeconds:60,documentServerOrigin:config?.remote.documentServerOrigin??null,editorConfig:phase==='active'?config?.remote.editorConfig??null:null,operations};
  },
  async content(token:string){const {scope,grant,row}=await binding(token);if(row.status!=='open'||row.closing_at||!row.remote_session_id&&row.created_at.getTime()+300000<now())throw new CloudError('FILE_NOT_FOUND');const value=await documents.content(scope,grant.fileId,grant.context);if(sha(value.bytes)!==grant.hash)throw new CloudError('FILE_INTEGRITY_FAILED');return value;},
  async renew(s:Scope,sid:string){const row=await session(s,sid);assertScope(s,row.mode==='edit'?'document.edit':'document.view');if(row.status!=='open'||row.expires_at.getTime()<=now()||row.closing_at)throw new CloudError('AUTH_EXPIRED');if(row.mode==='edit')await tx(s,true,async t=>{await authorizeDocument(t,row.file_version_id,{projectId:row.project_id,versionId:row.compilation_version_id??undefined},true);if(!await first(t,'docEditRenew',[row.binding_id,sid,deadline(row),row.edit_fence]))throw new CloudError('DOCUMENT_SESSION_BUSY');});return api.read(s,sid);},
  async resume(s:Scope,sid:string,_ref:string){return api.renew(s,sid);},
  async close(s:Scope,sid:string){const row=await session(s,sid);assertScope(s,row.mode==='edit'?'document.edit':'document.view');await tx(s,false,t=>rows(t,'docSessionClose',[sid]));return api.read(s,sid);},
  async revoke(s:Scope,sid:string){const row=await session(s,sid);assertScope(s,row.mode==='edit'?'document.edit':'document.view');await tx(s,row.mode==='edit',async t=>{await rows(t,'docSharedRevoke',[sid]);if(row.binding_id)await rows(t,'docEditRelease',[row.binding_id,sid,row.edit_fence]);});return api.read(s,sid);},
  async receive(token:string,raw:Uint8Array,headers:Parameters<ReturnType<typeof createDocumentEventVerifier>['verify']>[1],signal?:AbortSignal){
   const event=await events.verify(raw,headers),{scope:s,grant,row}=await binding(token),config=await configuration(s,row);
   if(event.sessionId!==row.remote_session_id||event.documentKey!==(config.remote.editorConfig.document as {key:string}).key||event.resourceId!==config.input.resourceId||event.version!==grant.fileId||event.tenant_id!==grant.tenantId||event.workspace_id!==grant.workspaceId||event.release_channel!==grant.channel||event.occurred_at*1000<grant.issuedAt-30000||event.occurred_at*1000>grant.expiresAt)throw new CloudError('FORBIDDEN');
   if(![2,6].includes(event.status)){if([3,4,7].includes(event.status))await tx(s,row.mode==='edit',async t=>{await rows(t,'docSessionFinish',[row.id,event.status===4?'closed':'failed']);if(row.binding_id)await rows(t,'docEditRelease',[row.binding_id,row.id,row.edit_fence]);});return {eventId:event.id,received:true};}
   if(grant.mode!=='edit')throw new CloudError('DOCUMENT_READ_ONLY');const eventKey='shared-'+event.id,eventHash=digest({...event,occurred_at:0}),old=await tx(s,true,t=>first(t,'docOperationRead',['office_save',eventKey]));
   if(old&&old.request_hash!==eventHash)throw new CloudError('REVISION_CONFLICT');const known=old&&['succeeded','candidate','conflict'].includes(old.status)&&await tx(s,false,t=>first(t,'docReceiptRead',[row.id,event.id]));
   if(!known&&row.status!=='open')throw new CloudError('FORBIDDEN');
   const op=old??await tx(s,true,async t=>{await rows(t,'docContextLock',['shared-event:'+row.id+':'+event.id]);const existing=await first(t,'docOperationRead',['office_save',eventKey]);if(existing){if(existing.request_hash!==eventHash)throw new CloudError('REVISION_CONFLICT');return existing;}return insert(t,'operation',{binding_id:row.binding_id,office_session_id:row.id,kind:'office_save',idempotency_key:eventKey,request_hash:eventHash,base_file_version_id:grant.fileId,expected_revision:row.expected_revision,candidate_file_version_id:null});});
   const eventFile=stable({session:row.id,event:event.id,kind:'event'});if(!op.run_id){try{await files.read(s,eventFile);}catch(e){if(!(e instanceof CloudError)||e.code!=='FILE_NOT_FOUND')throw e;try{await savePrivate(s,eventFile,grants.sealConfiguration(row.id,{token,event}));}catch(conflict){if(!(conflict instanceof CloudError)||conflict.code!=='REVISION_CONFLICT')throw conflict;throw new CloudError('CAPABILITY_RETRY_LATER');}}
    const file=await files.read(s,eventFile),key='shared-save-'+op.id,run=await createExecutionRepository(persistence,registryFor(row.id)).control(s,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:'0',operation:'start',payload:{projectId:row.project_id,versionId:row.compilation_version_id,target:key,maxUnits:4,steps:[{key:'save',kind:saveKind(row.id),handlerVersion:'1',validatorVersion:'1',dependencies:[],input:{sessionId:row.id,operationId:op.id,eventFile,eventHash:file.sha256},maxAttempts:4}]}});await tx(s,true,t=>rows(t,'docOperationRun',[op.id,run.runId]));
   }
   if(op.run_id){const recovery=createExecutionRepository(persistence,registryFor(row.id)),state=await recovery.read(s,String(op.run_id));if(state.state==='unknown_outcome'&&state.desiredState==='running'){const key='shared-reconcile-'+op.id+'-'+state.revision;await recovery.control(s,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:state.revision,operation:'resume',payload:{runId:op.run_id}});}}
   const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,22000);
   try{for(let i=0;i<40;i++){controller.signal.throwIfAborted();const result=await tx(s,true,t=>first(t,'docOperationId',[op.id]));if(result&&await tx(s,false,t=>first(t,'docReceiptRead',[row.id,event.id]))){const state=result.run_id?await createExecutionRepository(persistence,registryFor(row.id)).read(s,String(result.run_id)):null;if(!state||state.desiredState!=='running'||['succeeded','failed','cancelled','stale'].includes(String(state.state)))return {eventId:event.id,saved:true,resourceId:event.resourceId,version:String(result.candidate_file_version_id)};}await api.tickToken(token,'shared-callback-'+op.id,controller.signal);await new Promise(r=>setTimeout(r,25));}throw new CloudError('CAPABILITY_OUTCOME_UNKNOWN');}
   catch(e){if(controller.signal.aborted)throw new CloudError('CAPABILITY_RETRY_LATER');throw e;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  },
  async tickToken(token:string,owner:string,signal?:AbortSignal){
   const {scope:s,grant}=await binding(token);
   const execute:Provider['execute']=async(request,progress,executionSignal)=>{try{
    executionSignal.throwIfAborted();if(request.spec.input.sessionId!==grant.sessionId)throw new CloudError('FORBIDDEN');const bytes=await load(s,String(request.spec.input.eventFile));if(sha(bytes)!==request.spec.input.eventHash)throw new CloudError('FILE_INTEGRITY_FAILED');const saved=grants.openConfiguration(grant.sessionId,bytes) as unknown as {token:string;event:DocumentEvent};if(saved.token!==token)throw new CloudError('FORBIDDEN');const event=saved.event,row=await session(s,grant.sessionId),config=await configuration(s,row),op=required(await tx(s,true,t=>first(t,'docOperationId',[String(request.spec.input.operationId)])));
    if(await tx(s,false,t=>first(t,'docReceiptRead',[row.id,event.id])))return {kind:'success',value:{durable:true,fileVersionId:op.candidate_file_version_id,status:op.status},receipt:op.id};
    if(row.status!=='open'||row.mode!=='edit'||!event.saveUrl)throw new CloudError('FORBIDDEN');
    if(!op.candidate_file_version_id){const candidate=await office.fetchCandidate(event.saveUrl,executionSignal);verifyOffice(candidate,config.input.fileType);await options.boundary?.('candidate_downloaded',op.id);executionSignal.throwIfAborted();const prepared=await files.prepare(s,{id:op.id,name:config.input.title,mime:String((await files.read(s,grant.fileId)).mime),sha256:sha(candidate),size:candidate.length,purpose:'asset',origin:'internal'});if(prepared.status!=='confirmed'){await files.upload(s,op.id,bytesContent(candidate));await options.boundary?.('candidate_uploaded',op.id);await files.confirm(s,op.id);}await tx(s,true,t=>rows(t,'docOfficeCandidate',[op.id,op.id]));await options.boundary?.('candidate_confirmed',op.id);}
    await options.boundary?.('adoption_committing',op.id);const outcome=await tx(s,true,async t=>{
     if(!request.execution||!await first(t,'docWorkerFence',[request.execution.runId,request.stepId,request.execution.currentAttemptId,request.execution.fence]))throw new CloudError('EXECUTION_LEASE_LOST');let authorized=true;try{await authorizeDocument(t,grant.fileId,grant.context,true);}catch(e){if(!(e instanceof CloudError)||!['DOCUMENT_READ_ONLY','FILE_NOT_FOUND'].includes(e.code))throw e;authorized=false;}
     const current=required(await first(t,'docOperationId',[op.id]));if(await first(t,'docReceiptRead',[row.id,event.id]))return current.status;
     const currentSession=required(await first(t,'docSessionRead',[row.id]));if(currentSession.status!=='open')throw new CloudError('FORBIDDEN');const b=required(await first(t,'docSharedBinding',[row.binding_id]));
     // Expiry permits a new holder to acquire; only an actual release/takeover
     // changes ownership/fence. A delayed signed save may still adopt if unchanged.
     const valid=authorized&&b.current_file_id===grant.fileId&&b.asset_revision===row.expected_revision&&b.edit_owner_session_id===row.id&&String(b.edit_fence)===String(row.edit_fence),final=event.status===2;
     let av:Row|null=null;if(final&&valid){av=await insert(t,'version',{asset_id:b.asset_id,file_version_id:op.id,metadata:{operationId:op.id,officeSessionId:row.id,eventId:event.id}});if(!await first(t,'docAssetCurrent',[b.asset_id,av.id,row.expected_revision]))throw new CloudError('REVISION_CONFLICT');}
     const status=final?(valid?'succeeded':'conflict'):'candidate';await rows(t,'docOperationCandidate',[op.id,status,final&&!valid?'INPUT_STALE':null,av?.id??null]);await insert(t,'receipt',{office_session_id:row.id,provider_receipt_ref:event.id,payload_hash:op.request_hash,saved_file_version_id:op.id});if(final){await rows(t,'docEditRelease',[row.binding_id,row.id,row.edit_fence]);await rows(t,'docSessionFinish',[row.id,'closed']);}return status;
    });await options.boundary?.('adoption_committed',op.id);await progress({hasData:true,textChars:0,reasoningChars:0});return {kind:'success',value:{durable:true,fileVersionId:op.id,status:outcome},receipt:op.id};
   }catch(e){if(e instanceof CloudError&&['CAPABILITY_TRANSPORT','OBJECT_FAILED','PERSISTENCE_FAILED','EXECUTION_LEASE_LOST'].includes(e.code))return {kind:'deferred',code:'DOCUMENT_SAVE_RETRY',retryAfterMs:250};throw e;}};
   const worker=createExecutionWorker(persistence,{execute,querySupported:true,query:(r,sg,p)=>execute(r,p??(async()=>{}),sg)},registryFor(grant.sessionId),options.worker,{kinds:[saveKind(grant.sessionId)],refreshScope:()=>grants.scope(grant)},store);return worker.tick(s,owner,signal);
  },
 };
 return Object.freeze(api);
}
