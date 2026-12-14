import type {Scope} from '../scope.js';
import type {PersistencePort} from '../ports.js';
import type {createFileService} from '../files/service.js';
import {CloudError,errorEnvelope} from '../errors.js';
import {data,digest,parseExecutionCommand,type Data,type Provider,type Registry} from '../execution/contracts.js';
import {createExecutionRepository,rows,first,insert,type Run,type Goal} from '../execution/repository.js';
import {createExecutionWorker,type WorkerOptions,type ExecutionHooks} from '../execution/worker.js';
import {createCallLedger} from '../execution/calls.js';
import {createDeliveryService} from './service.js';
import {assembleDocx} from './assemble.js';
import {assembleMarkdown} from './markdown.js';
import {DELIVERY_METHOD,MAX_OUTPUT,safeFilename,stableId,validateSnapshot} from './contracts.js';
import {validateConversion,type ConversionPort} from './conversion.js';
import {tenderCommand} from '../tender/service.js';
const kinds=['delivery_assemble','delivery_register','delivery_convert'];
export const deliveryRegistry:Registry=Object.freeze(Object.fromEntries(kinds.map(k=>[k,{version:'1',validatorVersion:'1',verify:(v:Data)=>v.method===DELIVERY_METHOD&&v.kind===k}])));
const budget={calls:1,input:65536,output:MAX_OUTPUT*2,providers:{office:1}};
export function createDeliveryWorkflow(options:{parentRunId?:string;persistence:PersistencePort;files:ReturnType<typeof createFileService>;getScope:()=>Promise<Scope>;converter?:ConversionPort;worker?:WorkerOptions;boundary?:ExecutionHooks['boundary']}){
 const {persistence,files,getScope}=options,service=createDeliveryService(persistence,files);
 const repository=createExecutionRepository(persistence,deliveryRegistry,{parentRunId:options.parentRunId,accepted:async(t,r)=>{await service.attach(t,r);const g=(await first<Goal>(t,'exGoal',[r.goal_id]))!,grant=(await first(t,'exReadGrant',[g.authorization_id]))!;if(grant.resources.callBudget!==undefined){if(digest(grant.resources.callBudget)!==digest(budget))throw new CloudError('REVISION_CONFLICT');return;}const a=await insert(t,'authorization',r.project_id,{goal_id:g.id,subject_kind:grant.subject_kind,subject_ref:grant.subject_ref,requested_by_kind:grant.requested_by_kind,requested_by_ref:grant.requested_by_ref,actions:grant.actions,resources:{...grant.resources,callBudget:budget},policy_revision:t.scope.authzRevision,expires_at:grant.expires_at.toISOString()});await rows(t,'exSetAuthorization',[g.id,a.id]);}});
 const ledger=createCallLedger(persistence,getScope,service.store,budget,{boundary:async phase=>{await options.boundary?.(phase,'call');}});
 const bytes=async(scope:Scope,fileId:string,hash?:string)=>{const f=await files.read(scope,fileId);if(hash&&f.sha256!==hash||f.size>MAX_OUTPUT)throw new CloudError('FILE_INTEGRITY_FAILED');const chunks:Uint8Array[]=[];for await(const c of f.content)chunks.push(c);return Buffer.concat(chunks);};
 const execute:Provider['execute']=async(request,progress,signal)=>{
  try{
   signal.throwIfAborted();const s=await getScope(),i=request.spec.input,snapshot=validateSnapshot(await service.snapshot(s,String(i.snapshotId),String(i.snapshotHash)));if(snapshot.projectId!==i.projectId||snapshot.versionId!==i.versionId||digest(snapshot.scope)!==digest({tenantId:s.tenantId,workspaceId:s.workspaceId,productId:s.productId}))throw new CloudError('SCOPE_MISMATCH');let output:Data;
   await persistence.transaction(s,'execution.work',t=>service.validate(t,i));
   if(request.spec.kind==='delivery_assemble'){
    const markdown=snapshot.format==='md',format=markdown?'md':'docx',fileId=stableId({render:i.renderFingerprint,format,scope:snapshot.scope}),name=safeFilename(snapshot.documentName,markdown?snapshot.draft:true,format);
    const template=!markdown&&snapshot.templateFileId?await bytes(s,snapshot.templateFileId,snapshot.templateHash!):undefined;
    const result=markdown?assembleMarkdown(snapshot):await assembleDocx(snapshot,template);signal.throwIfAborted();await options.boundary?.(markdown?'markdown_assembled':'docx_assembled',request.attemptId);signal.throwIfAborted();
    const entry=await service.saveBytes(s,fileId,name,markdown?'text/markdown':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',result.bytes);await options.boundary?.(markdown?'markdown_confirmed':'docx_confirmed',request.attemptId);output=data({entry,audit:result.report});
   }else if(request.spec.kind==='delivery_convert'){
    if(!options.converter)return {kind:'waiting_capability',code:'ONLYOFFICE_CONVERSION_NOT_CONFIGURED'};
    const assembled=await service.result(s,request.execution!.runId,'delivery_assemble');if(!assembled)throw new CloudError('CONTRACT_INVALID');const entry=data(assembled.entry);
    const result=await ledger.call(request,{slot:'conversion',provider:'office',operation:'docx-pdf',version:options.converter.contractVersion,input:data({fileVersionId:entry.fileVersionId,hash:entry.sha256,render:i.renderFingerprint}),inputLimit:65536,outputLimit:MAX_OUTPUT*2,reuseKnown:true},async requestId=>{
     const response=await options.converter!.convert({scope:s,requestId,docx:await bytes(s,String(entry.fileVersionId),String(entry.sha256)),sourceHash:String(entry.sha256),snapshot},signal,e=>progress({...e,reasoningChars:0,toolCalls:1}));signal.throwIfAborted();const p=response.proof;
     try{validateConversion(snapshot,response,String(entry.sha256));}catch(e){if(signal.aborted)throw e;return {state:'failed',value:data({code:'CONVERSION_RESULT_REJECTED'}),receipt:requestId,usage:data({inputBytes:entry.size,outputBytes:response.pdf?.length??0})};}const entries=[];
     for(const [format,value] of [['docx',response.docx],['pdf',response.pdf]] as const){const fileId=stableId({requestId,format,scope:snapshot.scope});entries.push(await service.saveBytes(s,fileId,safeFilename(snapshot.documentName,snapshot.draft||!p.physicalVerified,format),format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',value));}
     await options.boundary?.('conversion_confirmed',request.attemptId);return {value:data({entries,audit:p}),receipt:requestId,usage:data({inputBytes:entry.size,outputBytes:response.pdf.length+response.docx.length})};
    });output=result;
   }else{
    const result=await service.result(s,request.execution!.runId,i.final?'delivery_convert':'delivery_assemble');if(!result)throw new CloudError('CONTRACT_INVALID');const audit=data(result.audit);output=data({entries:i.final?result.entries:[result.entry],audit,ready:!!i.final&&!snapshot.draft&&audit.physicalVerified===true&&!(audit.diagnostics as Data[]).some(d=>d.blocking)});
    for(const raw of output.entries as Data[]){const e=data(raw);const file=await bytes(s,String(e.fileVersionId),String(e.sha256));if(file.length!==e.size)throw new CloudError('FILE_INTEGRITY_FAILED');}
   }
   await progress({hasData:true,textChars:0,reasoningChars:0,toolCalls:1});signal.throwIfAborted();return {kind:'success',value:data({method:DELIVERY_METHOD,kind:request.spec.kind,...output}),receipt:'delivery-'+request.attemptId};
  }catch(e){const code=errorEnvelope(e,'delivery').error.code;if(signal.aborted||['CAPABILITY_OUTCOME_UNKNOWN','CAPABILITY_TRANSPORT'].includes(code))return {kind:'unknown',code};if(['AUTH_EXPIRED','FORBIDDEN','SCOPE_MISMATCH'].includes(code))return {kind:'authorization_required',code};return {kind:'known_failed',code};}
 };
 const provider:Provider={execute,querySupported:true,query:(r,s,p)=>execute(r,p??(async()=>{}),s)};
 const renew:NonNullable<ExecutionHooks['renewAuthorization']>=async(t,runId)=>{const r=(await first<Run>(t,'exReadRun',[runId]))!,g=(await first<Goal>(t,'exGoal',[r.goal_id]))!,a=(await first(t,'exReadGrant',[g.authorization_id]))!;if(a.revoked_at||a.subject_kind!==t.scope.actor.kind||a.subject_ref!==t.scope.actor.id)throw new CloudError('FORBIDDEN');if(a.expires_at.getTime()>=Math.min(t.scope.expiresAtMs,Date.now()+10000))return;const n=await insert(t,'authorization',r.project_id,{goal_id:g.id,subject_kind:a.subject_kind,subject_ref:a.subject_ref,requested_by_kind:a.requested_by_kind,requested_by_ref:a.requested_by_ref,actions:a.actions,resources:a.resources,policy_revision:t.scope.authzRevision,expires_at:new Date(t.scope.expiresAtMs).toISOString()});await rows(t,'exSetAuthorization',[g.id,n.id]);};
 const worker=createExecutionWorker(persistence,provider,deliveryRegistry,options.worker,{parentRunId:options.parentRunId,kinds,refreshScope:getScope,validateInput:service.validate,applyResult:service.apply,renewAuthorization:renew,...(options.boundary?{boundary:options.boundary}:{})},service.store);
 const api={service,
  async start(pid:string,vid:string,raw:unknown){const s=await getScope(),cmd=tenderCommand(raw),p=cmd.payload;if(Object.keys(p).sort((a,b)=>String(a).localeCompare(String(b),"en")).join()!=='fingerprint,formats,mode'||!['draft','candidate'].includes(String(p.mode))||!Array.isArray(p.formats)||!(p.formats.length===1&&p.formats[0]==='md'||p.formats.includes('docx')&&!p.formats.includes('md'))||p.formats.some(f=>!['md','docx','pdf'].includes(String(f)))||new Set(p.formats).size!==p.formats.length)throw new CloudError('CONTRACT_INVALID');const view=await service.preview(s,pid,vid,p.mode as 'draft'|'candidate',p.formats[0]==='md'?'md':'docx');if(view.fingerprint!==p.fingerprint)throw new CloudError('INPUT_STALE');if(!view.canAssemble)throw new CloudError('DELIVERY_NOT_READY');const saved=await service.persistSnapshot(s,view.snapshot),input=data({projectId:pid,versionId:vid,method:DELIVERY_METHOD,...saved,guardHash:view.snapshot.guardHash,renderFingerprint:digest({snapshot:view.fingerprint,formats:[...p.formats].sort((a,b)=>String(a).localeCompare(String(b),"en"))})});
   const specs=[{key:'assemble',kind:'delivery_assemble',dependencies:[],input},{key:p.formats[0]==='md'?'markdown':'docx',kind:'delivery_register',dependencies:['assemble'],input:data({...input,final:false})},...(p.formats.includes('pdf')?[{key:'convert',kind:'delivery_convert',dependencies:['docx'],input},{key:'complete',kind:'delivery_register',dependencies:['convert'],input:data({...input,final:true})}]:[])].map(step=>({...step,handlerVersion:'1',validatorVersion:'1',maxAttempts:2}));
   const key='delivery-'+String(input.renderFingerprint);return repository.control(s,parseExecutionCommand({schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:'0',operation:'start',payload:{projectId:pid,versionId:vid,target:key.slice(0,63),maxUnits:8,steps:specs}}));
  },
  async read(pid:string,vid:string){const s=await getScope(),view=await service.read(s,pid,vid);return {...view,deliveries:await Promise.all(view.deliveries.map(async d=>({...d,execution:await repository.read(s,String(d.run_id)),audit:await service.result(s,String(d.run_id),'delivery_convert')??await service.result(s,String(d.run_id),'delivery_assemble')})))};},
  async control(pid:string,vid:string,raw:unknown){const cmd=parseExecutionCommand(raw);if(['start','replan'].includes(cmd.operation))throw new CloudError('FORBIDDEN');const s=await getScope(),v=await service.read(s,pid,vid);if(!v.deliveries.some(d=>d.run_id===cmd.payload.runId))throw new CloudError('EXECUTION_NOT_FOUND');return repository.control(s,cmd);},
  tick:async(owner:string,signal?:AbortSignal)=>worker.tick(await getScope(),owner,signal),
  pending:async()=>persistence.transaction(await getScope(),'project.read',async t=>(await rows(t,'dlPending')).length>0),
 };return Object.freeze(api);
}
