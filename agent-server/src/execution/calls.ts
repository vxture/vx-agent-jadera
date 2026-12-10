import { randomUUID } from "node:crypto";
import type { Scope } from "../scope.js";
import { assertScope } from "../scope.js";
import type { PersistencePort } from "../ports.js";
import { CloudError } from "../errors.js";
import { data,digest,type Data,type ProviderRequest } from "./contracts.js";
import { authorization,first,locked,record,rows,sargs,type Lease,type Step,type Tx } from "./repository.js";
import type { ArtifactStore } from "./artifacts.js";
import { ProviderWireError } from "../platform/http.js";
import {contentParent} from './parent.js';

export interface CallSpec {readonly slot:string;readonly provider:string;readonly operation:string;readonly version:string;readonly input:Data;readonly inputLimit:number;readonly outputLimit:number;readonly reuseKnown?:boolean;readonly preflight?:()=>Promise<void>}
interface Call {id:string;status:string;request_hash:string;request_ref:string;file_version_id:string|null;result_hash:string|null;fence:string}
export interface CallResult {readonly value:Data;readonly receipt:string;readonly usage:Data|null;readonly state?:"not_sent"|"failed"}
export interface CallLedger {call(request:ProviderRequest,spec:CallSpec,send:(requestId:string)=>Promise<CallResult>):Promise<Data>}
/** Local durable recovery does not claim remote provider result retrieval. */
export function createCallLedger(persistence:PersistencePort,getScope:()=>Promise<Scope>,store:ArtifactStore,budget:{calls:number;input:number;output:number;providers?:Readonly<Record<string,number>>},hooks:{boundary?(stage:string):Promise<void>}={}):CallLedger{
  const transaction=async<T>(request:ProviderRequest,work:(tx:Tx)=>Promise<T>)=>{
    const scope=await getScope();assertScope(scope,"capability.invoke");
    return persistence.transaction(scope,"execution.work",async tx=>{
      const e=request.execution;if(!e)throw new CloudError("CONTRACT_INVALID");
      const run=await locked(tx,e.runId),auth=await authorization(tx,run),step=(await rows<Step>(tx,"exSteps",[run.id])).find(s=>s.id===request.stepId);
      const parent=await contentParent(tx,run);
      if(parent&&parent.run.desired_state!=='running')throw new CloudError('EXECUTION_STATE_INVALID');
      const lease=(await rows<Lease>(tx,"exLeases",[run.id])).find(l=>l.step_id===request.stepId);
      if(run.project_id!==e.projectId||run.current_plan_revision_id!==step?.plan_revision_id||run.desired_state!=="running"
        ||step.current_attempt_id!==e.currentAttemptId||!lease?.live||lease.fence!==e.fence)throw new CloudError("EXECUTION_LEASE_LOST");
      if(auth.subject_ref!==scope.actor.id||auth.subject_kind!==scope.actor.kind){
        const d=data(auth.resources.delegation);
        if(scope.mode!=="service"||scope.actor.id!==d.serviceActor||scope.requestedBy?.id!==auth.subject_ref||scope.requestedBy.kind!==auth.subject_kind||d.offline!==true)throw new CloudError("FORBIDDEN");
      }
      if(auth.resources.callBudget===undefined||digest(auth.resources.callBudget)!==digest(budget))throw new CloudError("REVISION_CONFLICT");
      return work(tx);
    });
  };
  return Object.freeze({async call(request:ProviderRequest,spec:CallSpec,send:(id:string)=>Promise<CallResult>){
    if(!/^[a-z0-9_-]{1,64}$/.test(spec.slot)||![spec.inputLimit,spec.outputLimit].every(n=>Number.isSafeInteger(n)&&n>=0))throw new CloudError("CONTRACT_INVALID");
    const hash=digest({input:spec.input,provider:spec.provider,operation:spec.operation,version:spec.version,inputLimit:spec.inputLimit,outputLimit:spec.outputLimit});
    const call=await transaction(request,async tx=>{
      if(spec.reuseKnown){const cached=await first<Call>(tx,'exKnownCall',[request.execution!.runId,request.stepId,hash]);if(cached)return cached;}
      let slot=spec.slot;
      for(let retry=0;retry<3;retry++){
        slot=spec.slot+(retry?"-r"+retry:"");
        const prior=await first<Call>(tx,"exCall",[request.attemptId,slot]);
        if(!prior)break;
        if(prior.request_hash!==hash)throw new CloudError("REVISION_CONFLICT");
        if(prior.status!=="not_sent")return prior;
        if(retry===2)throw new CloudError("EXECUTION_BUDGET_EXHAUSTED");
      }
      const run=await locked(tx,request.execution!.runId),totals=await first(tx,"exCallBudget",[run.goal_id]);
      const parent=await contentParent(tx,run,true);
      if(parent){
        if(parent.run.desired_state!=='running')throw new CloudError('EXECUTION_STATE_INVALID');
        if(spec.provider==='atlas'&&parent.grant.resources.contentPolicyRevision!==spec.version)throw new CloudError('REVISION_CONFLICT');
        const used=await first(tx,'exContentCallBudget',[parent.run.id]);
        const providers=data(parent.budget.providers),providerUsed=await first(tx,'exContentProviderCount',[parent.run.id,spec.provider]);
        if(Number(used?.calls)>=Number(parent.budget.calls)||Number(used?.input)+spec.inputLimit>Number(parent.budget.input)||Number(used?.output)+spec.outputLimit>Number(parent.budget.output)||providers[spec.provider]===undefined||Number(providerUsed?.count)>=Number(providers[spec.provider]))throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
      }
      const providerLimit=budget.providers?.[spec.provider];
      if(providerLimit!==undefined&&(!Number.isSafeInteger(providerLimit)||providerLimit<0||Number((await first(tx,'exCallProviderCount',[run.goal_id,spec.provider]))?.count)>=providerLimit))throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
      if(Number(totals?.calls)>=budget.calls||Number(totals?.input)+spec.inputLimit>budget.input||Number(totals?.output)+spec.outputLimit>budget.output)throw new CloudError("EXECUTION_BUDGET_EXHAUSTED");
      return (await first<Call>(tx,"exPrepareCall",[...sargs(tx.scope),tx.scope.orgId??null,run.project_id,run.id,request.stepId,request.attemptId,spec.provider,spec.operation,spec.version,slot,hash,request.execution!.fence,spec.inputLimit,spec.outputLimit]))!;
    });
    if(call.status==="succeeded"){
      const value=await store.load(await getScope(),call.file_version_id!,call.result_hash!);
      if(digest(value)!==call.result_hash){throw new CloudError("CAPABILITY_PROTOCOL");}return value;
    }
    if(call.status!=="prepared")throw new CloudError("CAPABILITY_OUTCOME_UNKNOWN");
    await hooks.boundary?.("call_prepared");
    try { await spec.preflight?.(); } catch(error) {
      // Existing transition graph is preserved. Both transitions commit atomically;
      // no observer sees sent and no transport is invoked on this refusal.
      await transaction(request,async tx=>{
        if(!(await rows(tx,'exSendCall',[call.id,request.execution!.fence])).length)throw new CloudError('EXECUTION_LEASE_LOST');
        if(!(await rows(tx,'exFinishCall',[call.id,'not_sent',null,null,null,null,error instanceof CloudError?error.code:'LOCAL_PREFLIGHT_REFUSED',request.execution!.fence])).length)throw new CloudError('EXECUTION_LEASE_LOST');
        await record(tx,await locked(tx,request.execution!.runId),'capability_not_sent');
      });
      throw error;
    }
    await transaction(request,async tx=>{
      if(!(await rows(tx,"exSendCall",[call.id,request.execution!.fence])).length)throw new CloudError("EXECUTION_LEASE_LOST");
      await record(tx,await locked(tx,request.execution!.runId),"capability_sent");
    });
    await hooks.boundary?.("call_sent");
    let result:CallResult;
    try{result=await send(call.request_ref);}catch(error){
      const code=error instanceof ProviderWireError?error.providerCode:"TRANSPORT_UNKNOWN";
      await transaction(request,async tx=>{await rows(tx,"exFinishCall",[call.id,"unknown",null,null,null,null,code,request.execution!.fence]);await record(tx,await locked(tx,request.execution!.runId),"capability_unknown");});
      throw new CloudError("CAPABILITY_OUTCOME_UNKNOWN");
    }
    const value=data(result.value,4194304),hashResult=digest(value);
    const file=result.state?null:await store.save(await getScope(),randomUUID(),value);
    await hooks.boundary?.("call_result_saved");
    await transaction(request,async tx=>{
      if(!(await rows(tx,"exFinishCall",[call.id,result.state??"succeeded",file,result.state?null:hashResult,result.receipt,result.usage?JSON.stringify(result.usage):null,result.state?"PROVIDER_REFUSED":null,request.execution!.fence])).length)throw new CloudError("EXECUTION_LEASE_LOST");
      await record(tx,await locked(tx,request.execution!.runId),"capability_settled");
    });
    await hooks.boundary?.("call_durable");
    if(result.state==="not_sent")throw new CloudError("CAPABILITY_RETRY_LATER");
    if(result.state)throw new CloudError("CAPABILITY_UNAVAILABLE");return value;
  }});
}
