import {randomUUID,randomBytes,createHash} from 'node:crypto';
import type {QueryResultRow} from 'pg';
import {CloudError} from '../errors.js';
import {assertScope,type Scope} from '../scope.js';
import type {PersistencePort,TransactionContext} from '../ports.js';
import {queryStatement} from '../persistence/session.js';
import type {createFileService} from '../files/service.js';
import {bytesContent} from '../objects/integrity.js';
import {id} from '../proposals/contracts.js';
import {digest,type Registry,type Provider,type Data} from '../execution/contracts.js';
import {createExecutionRepository} from '../execution/repository.js';
import {insert as executionInsert} from '../execution/repository.js';
import {createExecutionWorker,type WorkerOptions} from '../execution/worker.js';
import {authorizeDocument,type FileContext,createDocumentService} from './service.js';
import {verifyOffice} from './format.js';
import {createOfficeClient,type OfficeInput,type OfficeSession,type OfficeEvent} from '../capabilities/office.js';
type Row=QueryResultRow;
type Vault={put(kind:string,id:string,value:unknown,seconds:number):Promise<void>;read<T>(kind:string,id:string):Promise<T|null>};
export interface OfficeAuthority {scope:Scope;token():Promise<string>}
interface SessionSecret {context:FileContext;input:OfficeInput;remote?:OfficeSession;grant:string}
interface OperationSecret {event:OfficeEvent;sessionId:string}
const rows=async(t:TransactionContext,k:string,a:readonly unknown[]=[]) => (await queryStatement<Row>(t,k,a)).rows;
const first=async(t:TransactionContext,k:string,a:readonly unknown[]=[]) => (await rows(t,k,a))[0];
const required=(v:Row|undefined):Row=>{if(!v)throw new CloudError('FILE_NOT_FOUND');return v;};
const sha=(s:string|Uint8Array)=>createHash('sha256').update(s).digest('hex');
const assertActive=(signal?:AbortSignal)=>{if(signal?.aborted)throw new CloudError('EXECUTION_LEASE_LOST');};
/** The platform exposes receipt times, not an engine sequence or a finality marker.
 * Never choose a winner from contradictory terminal events or a full window. */
function orderedEvents(state:{events:OfficeEvent[];eventWindowFull:boolean},row:Row){
 if(state.eventWindowFull)throw new CloudError('CAPABILITY_OUTCOME_UNKNOWN');
 const events=state.events;
 if(events.some(e=>Date.parse(e.receivedAt)<row.created_at.getTime()-30000||Date.parse(e.receivedAt)>row.provider_expires_at.getTime()))throw new CloudError('CAPABILITY_PROTOCOL');
 const finals=events.filter(e=>e.status===2),closed=events.some(e=>e.status===4),failed=events.some(e=>[3,7].includes(e.status));
 if(finals.length>1||finals.length>0&&(closed||failed)||closed&&events.some(e=>e.status===6))throw new CloudError('CAPABILITY_PROTOCOL');
 return [...events].sort((a,b)=>(a.status===6?0:1)-(b.status===6?0:1)||Date.parse(a.receivedAt)-Date.parse(b.receivedAt)||a.eventId.localeCompare(b.eventId));
}
async function insert(t:TransactionContext,k:string,value:object){const s=t.scope;return required(await first(t,'docInsert_'+k,[JSON.stringify({id:randomUUID(),tenant_id:s.tenantId,workspace_id:s.workspaceId,product_id:s.productId,org_id:s.orgId??null,actor_kind:s.actor.kind,actor_ref:s.actor.id,...value})]));}
const registry:Registry=Object.freeze({office_collect:Object.freeze({version:'1',validatorVersion:'1',verify:(v:Data)=>v.collected===true&&typeof v.fileVersionId==='string'}),office_poll:Object.freeze({version:'1',validatorVersion:'1',verify:(v:Data)=>v.closed===true})});
/** Explicit composition: no listener, timer or background loop is created here.
 * The host invokes tick with the same credential family used by the BFF. */
export function createOfficeWorkspace(options:{persistence:PersistencePort;files:ReturnType<typeof createFileService>;office:ReturnType<typeof createOfficeClient>;vault:Vault;authority:(ref:string)=>Promise<OfficeAuthority>;origin:string;worker?:WorkerOptions;now?:()=>number;observeFailure?:(code:string)=>void;boundary?:(phase:string,operationId:string)=>Promise<void>}){
 const {persistence,files,office,vault}=options,now=options.now??Date.now,documents=createDocumentService(persistence,files),repository=createExecutionRepository(persistence,registry);
 const tx=<T>(s:Scope,edit:boolean,fn:(t:TransactionContext)=>Promise<T>)=>persistence.transaction(s,edit?'document.edit':'document.view',fn);
 async function session(s:Scope,sid:string){id(sid);return tx(s,false,t=>first(t,'docSessionRead',[sid]).then(required));}
 async function secret(sid:string){const value=await vault.read<SessionSecret>('office-session',sid);if(!value)throw new CloudError('AUTH_EXPIRED');return value;}
 async function live(s:Scope,row:Row,edit=false,preserveCandidate=false){
  const a=await options.authority(String(row.credential_ref));if(a.scope.actor.id!==s.actor.id||a.scope.actor.kind!==s.actor.kind||a.scope.tenantId!==s.tenantId||a.scope.workspaceId!==s.workspaceId||a.scope.productId!==s.productId)throw new CloudError('SCOPE_MISMATCH');
  const saved=await secret(row.id);const auth=await tx(a.scope,edit,t=>authorizeDocument(t,row.file_version_id,saved.context,edit));
  const acl=digest({context:saved.context,fileId:row.file_version_id,hash:auth.f.sha256,projectStatus:auth.p?.status??null,versionStatus:auth.v?.status??null,draftStatus:auth.d?.status??null,asset:auth.binding?.asset_id??null,revision:auth.binding?.asset_revision??null,authz:a.scope.authzRevision});
  if(!preserveCandidate&&acl!==row.acl_hash)throw new CloudError('INPUT_STALE');return {authority:a,saved,auth};
 }
 const api={
  async sweep(ref:string){
   const a=await options.authority(ref),pending=await tx(a.scope,false,t=>rows(t,'docPendingSessions'));
   for(const row of pending)await api.collect(a.scope,String(row.id));
   // A closed editor may still have a delayed R2 poll Run to settle. Keep its
   // wake reference until that durable work completes, including future retries.
   return pending.length+Number((await tx(a.scope,false,t=>first(t,'docPendingOfficeRuns')))?.count??0);
  },
  async resume(s:Scope,sid:string,ref:string){
   const row=await session(s,sid),saved=await secret(sid),a=await options.authority(ref);
   if(a.scope.actor.id!==s.actor.id||a.scope.tenantId!==s.tenantId||a.scope.workspaceId!==s.workspaceId||a.scope.productId!==s.productId||row.status!=='open'||(row.provider_expires_at??row.expires_at).getTime()<=now())throw new CloudError('AUTH_EXPIRED');
   assertScope(a.scope,row.mode==='edit'?'document.edit':'document.view');
   await tx(a.scope,false,t=>authorizeDocument(t,row.file_version_id,saved.context,false));
   await tx(a.scope,false,t=>rows(t,'docSessionCredential',[sid,ref]));
   await vault.put('office-fetch',saved.grant,{sessionId:sid,credentialRef:ref},Math.max(1,Math.ceil(((row.provider_expires_at??row.expires_at).getTime()-now())/1000)));
   if(row.mode==='edit')for(const run of await tx(a.scope,false,t=>rows(t,'docSessionRuns',[sid]))){
    const snapshot=await repository.read(a.scope,String(run.id));if(snapshot.state==='authorization_required')await repository.control(a.scope,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:'office-resume-'+randomUUID(),expectedRevision:String(snapshot.revision),operation:'resume',payload:{runId:run.id}});
   }
   return api.read(a.scope,sid);
  },
  async create(s:Scope,ref:string,fileId:string,context:FileContext,mode:'view'|'edit',key:string){
   assertScope(s,'document.view');if(!['view','edit'].includes(mode)||!/^[A-Za-z0-9._:-]{1,100}$/.test(key))throw new CloudError('CONTRACT_INVALID');
   let a=await tx(s,mode==='edit',t=>authorizeDocument(t,id(fileId),context,mode==='edit'));
   const fileType=String(a.f.display_name).split('.').at(-1)?.toLowerCase();if(!['docx','xlsx','pptx'].includes(fileType??''))throw new CloudError('DOCUMENT_FORMAT_INVALID');
   verifyOffice((await documents.content(s,fileId,context)).bytes,fileType!);
   if(mode==='edit'){if(a.d)throw new CloudError('DOCUMENT_READ_ONLY');await documents.register(s,fileId,context);a=await tx(s,true,t=>authorizeDocument(t,fileId,context,true));}
   const requestHash=digest({fileId,context,mode}),intent='office:'+key;
   const previous=await tx(s,false,t=>first(t,'docSessionIntent',[intent]));
   if(previous){const old=await secret(previous.id);if(digest({fileId:previous.file_version_id,context:old.context,mode:previous.mode})!==requestHash)throw new CloudError('REVISION_CONFLICT');return api.read(s,previous.id);}
   const localId=randomUUID(),grant=randomBytes(32).toString('base64url'),acl=digest({context,fileId,hash:a.f.sha256,projectStatus:a.p?.status??null,versionStatus:a.v?.status??null,draftStatus:a.d?.status??null,asset:a.binding?.asset_id??null,revision:a.binding?.asset_revision??null,authz:s.authzRevision});
   const input:OfficeInput={resourceId:'jadera-'+localId,version:fileId,title:String(a.f.display_name),fileType:fileType as OfficeInput['fileType'],mode,downloadUrl:options.origin+'/api/jadera/editor-content/'+grant,aclRevision:acl};
   // Session metadata and grants are encrypted before the platform can fetch.
   await vault.put('office-session',localId,{context,input,grant},9*3600);await vault.put('office-fetch',grant,{sessionId:localId,credentialRef:ref},9*3600);
   const row=await tx(s,mode==='edit',async t=>{
    const auth=await authorizeDocument(t,fileId,context,mode==='edit');let fence='0';
    if(mode==='edit'){const b=required(await first(t,'docBindingId',[auth.binding!.asset_id])),lease=await first(t,'docEditAcquire',[b.id,localId,new Date(now()+900000)]);if(!lease)throw new CloudError('DOCUMENT_SESSION_BUSY');fence=lease.edit_fence;}
    return insert(t,'session',{id:localId,file_version_id:fileId,mode,provider_session_ref:intent,expires_at:new Date(now()+9*3600000).toISOString(),expected_revision:auth.binding?.asset_revision??'0',status:'open',project_id:auth.p?.id??null,compilation_version_id:auth.v?.id??null,draft_id:auth.d?.id??null,binding_id:auth.binding?.id??null,credential_ref:ref,acl_hash:acl,fetch_digest:sha(grant),editor_config_ref:localId,edit_fence:fence});
   });
   try{
    const authority=await options.authority(ref);const remote=await office.create(await authority.token(),input);
    await vault.put('office-session',localId,{context,input,grant,remote},Math.max(1,Math.ceil((Date.parse(remote.expiresAt)-now())/1000)));
    await tx(authority.scope,mode==='edit',async t=>{await rows(t,'docSessionReady',[row.id,remote.sessionId,remote.leaseExpiresAt,remote.editDeadline,remote.expiresAt]);if(mode==='edit'&&!await first(t,'docEditRenew',[row.binding_id,row.id,remote.leaseExpiresAt,row.edit_fence]))throw new CloudError('DOCUMENT_SESSION_BUSY');});
   }catch(e){
    // Persisted dispatch intent remains. No retry of ambiguous remote creation.
    if(e instanceof CloudError&&['AUTH_EXPIRED','DEPENDENCY_UNAVAILABLE'].includes(e.code))throw e;
    throw new CloudError('DOCUMENT_SESSION_UNKNOWN');
   }
   return api.read(s,row.id);
  },
  async read(s:Scope,sid:string){
   const row=await session(s,sid),saved=await secret(sid);await live(s,row,false,!!row.closing_at||row.status!=='open');
   const operations=await tx(s,false,t=>rows(t,'docSessionOperations',[sid]));
   const expired=(row.provider_expires_at??row.expires_at).getTime()<=now(),editingEnded=row.lease_expires_at&&row.lease_expires_at.getTime()<=now()||row.edit_deadline&&row.edit_deadline.getTime()<=now();
   return {sessionId:sid,mode:row.mode,status:row.status==='open'&&expired?'expired':row.status,phase:expired?'expired':row.status==='failed'||operations.some(o=>o.status==='failed')?'failed':row.status==='closed'?'closed':!row.remote_session_id?'unknown':row.closing_at||editingEnded?'saving':'active',leaseExpiresAt:row.lease_expires_at,editDeadline:row.edit_deadline,expiresAt:row.provider_expires_at,renewAfterSeconds:saved.remote?.renewAfterSeconds??null,documentServerOrigin:saved.remote?.documentServerOrigin??null,editorConfig:row.status==='open'&&!row.closing_at&&!editingEnded&&!expired?saved.remote?.editorConfig??null:null,operations};
  },
  async content(grant:string){
   if(!/^[A-Za-z0-9_-]{43}$/.test(grant))throw new CloudError('FILE_NOT_FOUND');const g=await vault.read<{sessionId:string;credentialRef:string}>('office-fetch',grant);if(!g)throw new CloudError('FILE_NOT_FOUND');
   const a=await options.authority(g.credentialRef),row=await session(a.scope,g.sessionId);
   if(row.status!=='open'||row.closing_at||row.fetch_digest!==sha(grant)||row.expires_at.getTime()<=now()||!row.remote_session_id&&row.created_at.getTime()+300000<=now()||row.lease_expires_at&&row.lease_expires_at.getTime()<=now())throw new CloudError('FILE_NOT_FOUND');
   const v=await live(a.scope,row,row.mode==='edit');return documents.content(v.authority.scope,row.file_version_id,v.saved.context);
  },
  async renew(s:Scope,sid:string){
   const row=await session(s,sid);if(row.status!=='open'||row.closing_at||!row.remote_session_id||row.lease_expires_at.getTime()<=now()||row.edit_deadline.getTime()<=now())throw new CloudError('AUTH_EXPIRED');
   const v=await live(s,row,row.mode==='edit'),remote=await office.renew(await v.authority.token(),row.remote_session_id,v.saved.input);
   if(Date.parse(String(remote.editDeadline))!==row.edit_deadline.getTime()||Date.parse(String(remote.expiresAt))!==row.provider_expires_at.getTime())throw new CloudError('CAPABILITY_PROTOCOL');
   await tx(v.authority.scope,row.mode==='edit',async t=>{await rows(t,'docSessionLease',[sid,remote.leaseExpiresAt]);if(row.mode==='edit'&&!await first(t,'docEditRenew',[row.binding_id,sid,remote.leaseExpiresAt,row.edit_fence]))throw new CloudError('EXECUTION_LEASE_LOST');});return api.read(v.authority.scope,sid);
  },
  async close(s:Scope,sid:string){
   const row=await session(s,sid),v=await live(s,row,row.mode==='edit');await tx(v.authority.scope,false,async t=>{await rows(t,'docSessionClose',[sid]);if(row.mode==='view')await rows(t,'docSessionFinish',[sid,'closed']);});
   if(row.mode==='edit'){
    await repository.control(v.authority.scope,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:'office-poll-'+sid,expectedRevision:'0',operation:'start',payload:{projectId:row.project_id,versionId:row.compilation_version_id,target:'office-poll-'+sid,maxUnits:1,steps:[{key:'poll',kind:'office_poll',handlerVersion:'1',validatorVersion:'1',dependencies:[],input:{pollSessionId:sid},maxAttempts:1}]}});
    return api.collect(v.authority.scope,sid);
   }return api.read(v.authority.scope,sid);
  },
  async collect(s:Scope,sid:string,signal?:AbortSignal){
   assertActive(signal);
   const row=await session(s,sid);if(row.mode!=='edit'||row.status!=='open'||!row.remote_session_id)return api.read(s,sid);
   assertScope(s,'document.edit');const v=await live(s,row,false,true);if(row.provider_expires_at.getTime()<=now())throw new CloudError('AUTH_EXPIRED');
   let events:OfficeEvent[];
   try{events=orderedEvents(await office.read(await v.authority.token(),row.remote_session_id,v.saved.input,signal),row);assertActive(signal);}
   catch(e){
    assertActive(signal);
    if(e instanceof CloudError&&['CAPABILITY_PROTOCOL','CAPABILITY_OUTCOME_UNKNOWN'].includes(e.code))await tx(v.authority.scope,true,async t=>{await rows(t,'docSessionFinish',[sid,'failed']);await rows(t,'docEditRelease',[row.binding_id,sid,row.edit_fence]);});
    throw e;
   }
   for(const event of events){
    assertActive(signal);
    if([3,7].includes(event.status)){await tx(v.authority.scope,true,async t=>{await rows(t,'docSessionFinish',[sid,'failed']);await rows(t,'docEditRelease',[row.binding_id,sid,row.edit_fence]);});break;}
    if(event.status===4){await tx(v.authority.scope,true,async t=>{await rows(t,'docSessionFinish',[sid,'closed']);await rows(t,'docEditRelease',[row.binding_id,sid,row.edit_fence]);});break;}
    if(![2,6].includes(event.status))continue;
    const eventKey='office-'+event.eventId,requestHash=digest({sessionId:sid,event});
    const op=await tx(v.authority.scope,true,async t=>{const old=await first(t,'docOperationRead',['office_save',eventKey]);if(old){if(old.request_hash!==requestHash)throw new CloudError('REVISION_CONFLICT');return old;}return insert(t,'operation',{binding_id:row.binding_id,office_session_id:sid,kind:'office_save',idempotency_key:eventKey,request_hash:requestHash,base_file_version_id:row.file_version_id,expected_revision:row.expected_revision,candidate_file_version_id:null});});
    if(op.run_id||['succeeded','conflict'].includes(op.status))continue;
    await vault.put('office-operation',op.id,{event,sessionId:sid},Math.max(1,Math.ceil((row.provider_expires_at.getTime()-now())/1000)));
    const result=await repository.control(v.authority.scope,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:'office-'+op.id,expectedRevision:'0',operation:'start',payload:{projectId:row.project_id,versionId:row.compilation_version_id,target:'office-'+op.id,maxUnits:4,steps:[{key:'collect',kind:'office_collect',handlerVersion:'1',validatorVersion:'1',dependencies:[],input:{operationId:op.id,sessionId:sid},maxAttempts:4}]}});
    await tx(v.authority.scope,true,t=>rows(t,'docOperationRun',[op.id,result.runId]));
   }
   return api.read(v.authority.scope,sid);
  },
  async tick(ref:string,owner:string,signal?:AbortSignal){
   const authority=await options.authority(ref),s=authority.scope;
   const handle=async(operationId:string,sessionId:string,request:import('../execution/contracts.js').ProviderRequest,executionSignal:AbortSignal):Promise<import('../execution/contracts.js').ProviderResult>=>{
    assertActive(executionSignal);
    assertScope(s,'document.edit');const row=await session(s,sessionId),v=await live(s,row,false,true),saved=await vault.read<OperationSecret>('office-operation',operationId);if(!saved||saved.sessionId!==sessionId)throw new CloudError('AUTH_EXPIRED');
    const op=required(await tx(s,true,t=>first(t,'docOperationId',[operationId])));if(['succeeded','conflict'].includes(op.status))return {kind:'success',value:{collected:true,fileVersionId:op.candidate_file_version_id,status:op.status},receipt:op.id};
    if(row.provider_expires_at.getTime()<=now()||row.status==='failed')throw new CloudError('AUTH_EXPIRED');
    const event=saved.event;if(!event.saveUrl)throw new CloudError('CAPABILITY_PROTOCOL');
    // Re-read trusted receipt immediately before fetching; no caller supplied URL.
    const events=orderedEvents(await office.read(await v.authority.token(),row.remote_session_id,v.saved.input,executionSignal),row);assertActive(executionSignal);if(!events.some(e=>digest(e)===digest(event)))throw new CloudError('CAPABILITY_PROTOCOL');
    if(op.candidate_file_version_id===op.id){await files.read(s,op.id);}
    else{
     // A public upload cannot impersonate an Office receipt by reserving its
     // operation UUID. Before the server's candidate fact exists, always bind
     // the intent to bytes fetched from the trusted event and compare its hash.
     const bytes=await office.fetchCandidate(event.saveUrl,executionSignal);assertActive(executionSignal);verifyOffice(bytes,v.saved.input.fileType);await options.boundary?.('candidate_downloaded',op.id);assertActive(executionSignal);
     const prepared=await files.prepare(s,{id:op.id,name:v.saved.input.title,mime:String(v.auth.f.mime_type),sha256:sha(bytes),size:bytes.length,purpose:'asset',origin:'internal'});
     assertActive(executionSignal);if(prepared.status!=='confirmed'){await files.upload(s,op.id,bytesContent(bytes));await options.boundary?.('candidate_uploaded',op.id);assertActive(executionSignal);await files.confirm(s,op.id);}
    }
    await tx(s,true,async t=>{assertActive(executionSignal);await rows(t,'docOfficeCandidate',[op.id,op.id]);assertActive(executionSignal);});await options.boundary?.('candidate_confirmed',op.id);assertActive(executionSignal);
    if(event.status===6)return {kind:'success',value:{collected:true,fileVersionId:op.id,status:'checkpoint'},receipt:op.id};
    // A later contradictory receipt must not race the download into a commit.
    const latest=orderedEvents(await office.read(await v.authority.token(),row.remote_session_id,v.saved.input,executionSignal),row);assertActive(executionSignal);if(!latest.some(e=>digest(e)===digest(event)))throw new CloudError('CAPABILITY_PROTOCOL');await options.boundary?.('adoption_committing',op.id);
    const outcome=await tx(s,true,async t=>{
     assertActive(executionSignal);
     let authorized=true;try{await authorizeDocument(t,row.file_version_id,v.saved.context,true);}catch(e){if(!(e instanceof CloudError)||!['DOCUMENT_READ_ONLY','FILE_NOT_FOUND'].includes(e.code))throw e;authorized=false;}
     if(!request.execution||!await first(t,'docWorkerFence',[request.execution.runId,request.stepId,request.execution.currentAttemptId,request.execution.fence]))throw new CloudError('EXECUTION_LEASE_LOST');
     const current=required(await first(t,'docOperationId',[op.id]));if(['succeeded','conflict'].includes(current.status))return current.status;
     const b=required(await first(t,'docBindingId',[v.auth.binding!.asset_id]));
     const valid=authorized&&b.current_file_id===row.file_version_id&&b.asset_revision===row.expected_revision&&b.edit_owner_session_id===row.id&&String(b.edit_fence)===String(row.edit_fence);
     assertActive(executionSignal);const av=valid?await insert(t,'version',{asset_id:b.asset_id,file_version_id:op.id,metadata:{operationId:op.id,officeSessionId:row.id,eventId:event.eventId}}):null;
     if(av&&!await first(t,'docAssetCurrent',[b.asset_id,av.id,row.expected_revision]))throw new CloudError('REVISION_CONFLICT');
     await rows(t,'docOperationCandidate',[op.id,valid?'succeeded':'conflict',valid?null:'INPUT_STALE',av?.id??null]);
     if(valid)await insert(t,'receipt',{office_session_id:row.id,provider_receipt_ref:event.eventId,payload_hash:op.request_hash,saved_file_version_id:op.id});
     await rows(t,'docEditRelease',[row.binding_id,row.id,row.edit_fence]);await rows(t,'docSessionFinish',[row.id,'closed']);assertActive(executionSignal);return valid?'succeeded':'conflict';
    });await options.boundary?.('adoption_committed',op.id);return {kind:'success',value:{collected:true,fileVersionId:op.id,status:outcome},receipt:op.id};
   };
   const execute:Provider['execute']=async(request,progress,executionSignal)=>{try{
    assertActive(executionSignal);
    if(request.spec.kind==='office_poll'){
     const sid=String(request.spec.input.pollSessionId),row=await session(s,sid);
     if(row.status==='closed')return {kind:'success',value:{closed:true},receipt:'closed-'+sid};
     if(row.status!=='open'||row.provider_expires_at.getTime()<=now())return {kind:'known_failed',code:'OFFICE_SAVE_EXPIRED'};
     await api.collect(s,sid,executionSignal);return {kind:'deferred',code:'OFFICE_SAVE_PENDING',retryAfterMs:5000};
    }
    const value=await handle(String(request.spec.input.operationId),String(request.spec.input.sessionId),request,executionSignal);await progress({hasData:true,textChars:0,reasoningChars:0});return value;
   }catch(e){
    if(executionSignal.aborted)return {kind:'unknown',code:'EXECUTOR_STOPPED'};
    options.observeFailure?.(e instanceof CloudError?e.code:'UNEXPECTED_OFFICE_FAILURE');
    if(e instanceof CloudError&&['AUTH_EXPIRED','FORBIDDEN','SCOPE_MISMATCH'].includes(e.code))return {kind:'authorization_required',code:'OFFICE_AUTH_REQUIRED'};
    if(e instanceof CloudError&&['CAPABILITY_TRANSPORT','OBJECT_FAILED','PERSISTENCE_FAILED','EXECUTION_LEASE_LOST'].includes(e.code))return {kind:'deferred',code:'OFFICE_SAVE_RETRY',retryAfterMs:1000};
    if(request.spec.kind==='office_collect')await tx(s,true,async t=>{
     const row=required(await first(t,'docSessionRead',[String(request.spec.input.sessionId)]));
     await rows(t,'docOperationFailure',[String(request.spec.input.operationId),e instanceof CloudError?e.code:'INTERNAL_ERROR']);
     await rows(t,'docSessionFinish',[String(request.spec.input.sessionId),'failed']);
     await rows(t,'docEditRelease',[row.binding_id,row.id,row.edit_fence]);
    });
    return {kind:'known_failed',code:'OFFICE_SAVE_FAILED'};
   }};
   const provider:Provider={querySupported:true,execute,query:(r,sg,p)=>execute(r,p??(async()=>{}),sg)};
   const worker=createExecutionWorker(persistence,provider,registry,options.worker,{kinds:['office_poll','office_collect'],refreshScope:async()=> (await options.authority(ref)).scope,renewAuthorization:async(t,runId)=>{
    const steps=await rows(t,'exSteps',[runId]);if(!steps.length||steps.some(step=>!['office_poll','office_collect'].includes(step.kind)))throw new CloudError('CAPABILITY_UNAVAILABLE');
    const run=required(await first(t,'exReadRun',[runId])),goal=required(await first(t,'exGoal',[run.goal_id])),grant=required(await first(t,'exReadGrant',[goal.authorization_id]));
    if(grant.revoked_at||grant.subject_kind!==t.scope.actor.kind||grant.subject_ref!==t.scope.actor.id||t.scope.mode!=='obo')throw new CloudError('FORBIDDEN');
    if(grant.expires_at.getTime()>=Math.min(t.scope.expiresAtMs,Date.now()+10000))return;
    const renewed=await executionInsert<{id:string}>(t,'authorization',goal.project_id,{subject_kind:grant.subject_kind,subject_ref:grant.subject_ref,requested_by_kind:grant.requested_by_kind,requested_by_ref:grant.requested_by_ref,goal_id:goal.id,actions:grant.actions,resources:grant.resources,policy_revision:t.scope.authzRevision,expires_at:new Date(t.scope.expiresAtMs).toISOString()});
    await rows(t,'exSetAuthorization',[goal.id,renewed.id]);
   }});
   return worker.tick(s,owner,signal);
  },
 };
 return Object.freeze(api);
}
