import type { Scope } from "../scope.js";
import { assertScope } from "../scope.js";
import type { PersistencePort } from "../ports.js";
import { CloudError } from "../errors.js";
import {contentParent} from './parent.js';
import { data,digest,canonical,providerResult,validateProgress,type Provider,type ProviderResult,type ProviderRequest,type Progress,type Registry,type State } from "./contracts.js";
import type { ArtifactStore } from "./artifacts.js";
import { randomUUID,randomInt } from "node:crypto";
import { rows,first,insert,locked,authorization,stepState,phase,record,derive,sargs,
  type Run,type Step,type Attempt,type Artifact,type Lease,type Tx } from "./repository.js";

export interface WorkerOptions {
  readonly leaseMs:number; readonly heartbeatMs:number; readonly pollMs:number;
  readonly idleMs:number; readonly firstDataMs:number; readonly maxConcurrentPerScope:number;
  readonly retryBaseMs:number;
}
export const defaultWorkerOptions:WorkerOptions=Object.freeze({leaseMs:30000,heartbeatMs:5000,pollMs:250,idleMs:120000,firstDataMs:120000,maxConcurrentPerScope:2,retryBaseMs:1000});
interface Claim {run:Run;step:Step;attempt:Attempt;fence:string;owner:string;recovery:boolean}
export interface ExecutionHooks {
  readonly kinds?:readonly string[];
  readonly parentRunId?:string|undefined;
  boundary?(phase:string,attemptId:string):Promise<void>;
  now?():number;
  refreshScope?(previous:Scope):Promise<Scope>;
  validateInput?(transaction:Tx,input:import("./contracts.js").Data):Promise<void>;
  /** Trusted domain adoption shares the fenced checkpoint transaction. */
  applyResult?(transaction:Tx,value:import('./contracts.js').Data,spec:import('./contracts.js').StepSpec,runId:string):Promise<void|{kind:'needs_input';choices:readonly string[]}>;
  /** Trusted host reasserts the same bounded delegation from fresh identity.
   * Never supplied by an execution command or a model. */
  renewAuthorization?(transaction:Tx,runId:string):Promise<void>;
}
function optionsValid(o:WorkerOptions):void{
  for(const v of Object.values(o))if(!Number.isInteger(v)||v<1||v>3600000)throw new CloudError("CONTRACT_INVALID");
  if(o.heartbeatMs*2>=o.leaseMs||o.maxConcurrentPerScope>8)throw new CloudError("CONTRACT_INVALID");
}
export function retryDelay(attempt:number,base:number,retryAfter=0):number {
  return Math.min(3600000,Math.max(retryAfter,base*2**Math.min(attempt-1,6)+randomInt(Math.max(1,Math.ceil(base/4)))));
}
export function createExecutionWorker(persistence:PersistencePort,provider:Provider,registry:Registry,
  options:WorkerOptions=defaultWorkerOptions,hooks:ExecutionHooks={},artifacts?:ArtifactStore){
  optionsValid(options);
  const refreshed=async(s:Scope):Promise<Scope>=>{
    const next=hooks.refreshScope?await hooks.refreshScope(s):s;
    if(next.tenantId!==s.tenantId||next.workspaceId!==s.workspaceId||next.productId!==s.productId||next.actor.id!==s.actor.id||next.actor.kind!==s.actor.kind||next.mode!==s.mode)throw new CloudError("SCOPE_MISMATCH");
    return next;
  };
  const tx=async<T>(s:Scope,work:(t:Tx)=>Promise<T>)=>persistence.transaction(await refreshed(s),"execution.work",work);
  const check=async(t:Tx,c:Claim):Promise<Run>=>{
    const r=await locked(t,c.run.id),leases=await rows<Lease>(t,"exLeases",[r.id]);
    const l=leases.find(x=>x.step_id===c.step.id);
    if(!l?.live||l.owner_ref!==c.owner||l.fence!==c.fence)throw new CloudError("EXECUTION_LEASE_LOST");
    if(r.current_plan_revision_id!==c.step.plan_revision_id)throw new CloudError("EXECUTION_LEASE_LOST");
    await hooks.renewAuthorization?.(t,r.id);await authorization(t,r);
    const parent=await contentParent(t,r);
    if(parent&&parent.run.desired_state!=='running'&&r.desired_state==='running'){
      r.desired_state=parent.run.desired_state;r.control_reason='parent_'+parent.run.desired_state;
      await record(t,r,'parent_control');
    }
    return r;
  };
  const claim=async(scope:Scope,owner:string):Promise<Claim|undefined>=>tx(scope,async t=>{
    if(!(await first(t,"exScopeLock"))?.acquired)return undefined;
    if(Number((await first(t,"exLiveLeases"))?.count)>=options.maxConcurrentPerScope)return undefined;
    const r=await first<Run>(t,hooks.kinds?'exClaimRunOfKinds':'exClaimRun',hooks.kinds?[hooks.kinds,scope.actor.kind,scope.actor.id,hooks.parentRunId??null]:[]);if(!r)return undefined;
    try{
      await hooks.renewAuthorization?.(t,r.id);
      const auth=await authorization(t,r);
      const parent=await contentParent(t,r);
      if(parent&&parent.run.desired_state!=='running'){
        r.desired_state=parent.run.desired_state;r.control_reason='parent_'+parent.run.desired_state;
        for(const s of await rows<Step>(t,'exSteps',[r.id]))if(s.plan_revision_id===r.current_plan_revision_id&&!['succeeded','running','verifying','reconciling','unknown_outcome'].includes(s.status)){
          await stepState(t,s,r.desired_state);await rows(t,'exDispatch',[s.id,'paused',null]);
        }
        await derive(t,r);await record(t,r,'parent_control');return undefined;
      }
      const actor=scope.actor;
      if(auth.subject_kind!==actor.kind||auth.subject_ref!==actor.id){
        if(scope.mode!=="service"||scope.requestedBy?.kind!==auth.subject_kind||scope.requestedBy.id!==auth.subject_ref)throw new CloudError("FORBIDDEN");
      }
    }catch(e){
      if(!(e instanceof CloudError))throw e;
      const ss=(await rows<Step>(t,"exSteps",[r.id])).filter(s=>s.plan_revision_id===r.current_plan_revision_id&&s.status!=="succeeded");
      for(const s of ss)await stepState(t,s,"authorization_required");
      r.observed_state="authorization_required";r.control_reason="authorization";await record(t,r,"authorization");return undefined;
    }
    const steps=(await rows<Step>(t,"exSteps",[r.id])).filter(s=>s.plan_revision_id===r.current_plan_revision_id);
    const leases=await rows<Lease>(t,"exLeases",[r.id]);
    if(leases.filter(l=>l.live).length>=options.maxConcurrentPerScope)return undefined;
    const attempts=await rows<Attempt>(t,"exAttempts",[r.id]);
    const s=steps.find(step=>["queued","running","verifying","waiting_retry","reconciling"].includes(step.status)
      &&(!step.next_run_at||step.next_run_at.getTime()<=Date.now())
      &&!leases.some(l=>l.step_id===step.id&&l.live)
      &&step.artifact_contract.dependencies.every(key=>steps.some(dep=>dep.artifact_contract.key===key&&dep.status==="succeeded")));
    if(!s)return undefined;
    const previous=attempts.find(a=>a.id===s.current_attempt_id);
    const recovery=!!previous&&["dispatch_intent","receiving","unknown","result_durable","verified"].includes(previous.dispatch_state)
      &&previous.outcome!=="failed";
    if(r.desired_state!=="running"&&!recovery){
      await stepState(t,s,r.desired_state);await rows(t,"exDispatch",[s.id,"paused",null]);await derive(t,r);await record(t,r,"control_settled");return undefined;
    }
    const spec=s.artifact_contract,handler=registry[spec.kind];
    if(!handler||handler.version!==spec.handlerVersion||handler.validatorVersion!==spec.validatorVersion){
      await stepState(t,s,"waiting_capability");await derive(t,r);await record(t,r,"capability");return undefined;
    }
    const lease=await first<Lease>(t,"exLease",[...sargs(scope),r.project_id,r.id,s.id,owner,options.leaseMs]);if(!lease)return undefined;
    if(previous&&previous.dispatch_state==="prepared"&&previous.outcome==="pending"){
      await phase(t,previous,"prepared","failed",null,"NOT_DISPATCHED","not_sent");
      await rows(t,"exSetBudget",[previous.id,"released",null]);
    }
    const generations=attempts.filter(a=>a.step_id===s.id&&!a.resumed_from_attempt_id).length;
    const auth=await authorization(t,r),used=Number((await first(t,"exBudget",[r.goal_id]))?.units??0);
    if(!recovery&&(generations>=spec.maxAttempts||used>=Number(auth.resources.maxUnits))){
      await stepState(t,s,"failed");r.control_reason="budget_or_attempt_limit";
      await rows(t,"exRelease",[s.id,owner,lease.token]);await rows(t,"exDispatch",[s.id,"completed",null]);
      await derive(t,r);await record(t,r,"limit");return undefined;
    }
    const a=await insert<Attempt>(t,"attempt",r.project_id,{run_id:r.id,step_id:s.id,input_fingerprint:s.input_fingerprint,
      dispatch_state:recovery?previous!.dispatch_state:"prepared",outcome:"pending",
      provider_request_ref:recovery?previous!.provider_request_ref:null,result_artifact_id:recovery?previous!.result_artifact_id:null,
      execution_fence:lease.token,resumed_from_attempt_id:recovery?previous!.id:null});
    if(!recovery)await insert(t,"budget",r.project_id,{authorization_id:auth.id,attempt_id:a.id,reserved_units:1,status:"reserved"});
    await stepState(t,s,recovery&&a.result_artifact_id?"verifying":recovery?"reconciling":"running",a.id);
    await rows(t,"exDispatch",[s.id,"claimed",null]);await derive(t,r);await record(t,r,"claimed");
    return {run:r,step:s,attempt:a,fence:lease.token,owner,recovery};
  });
  const tick=async(scope:Scope,owner:string,signal?:AbortSignal):Promise<boolean>=>{
    assertScope(scope,"execution.work");
    if(signal?.aborted)return false;
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(owner))throw new CloudError("CONTRACT_INVALID");
    const c=await claim(scope,owner);if(!c)return false;
    const a=c.attempt,s=c.step,abort=new AbortController();
    const onStop=()=>abort.abort();signal?.addEventListener("abort",onStop,{once:true});
    if(signal?.aborted)abort.abort();
    let renewal:Promise<void>=Promise.resolve(),progressChain:Promise<void>=Promise.resolve(),lost=false,stopped=false,closed=false;
    const now=hooks.now??Date.now;
    let lastData=now(),started=now(),seen=false,monitoring=false,progressPending=0;
    const interval=setInterval(()=>{
      renewal=renewal.then(async()=>{
        if(stopped)return;
        await tx(scope,async t=>{
          const run=await check(t,c);
          if(run.content_parent_run_id&&run.control_reason?.startsWith('parent_')&&run.desired_state!=='running')abort.abort();
          if(!(await rows(t,"exRenew",[s.id,owner,c.fence,options.leaseMs])).length)throw new CloudError("EXECUTION_LEASE_LOST");
        });
        // Provider idle excludes local dispatch/adoption and backpressure while
        // a validated frame is being persisted. PG has its own bounded query.
        if(monitoring&&!progressPending&&now()-(seen?lastData:started)>(seen?options.idleMs:options.firstDataMs))abort.abort();
      }).catch(()=>{lost=true;abort.abort();});
    },options.heartbeatMs);
    const boundary=async(name:string)=>{await hooks.boundary?.(name,a.id);if(lost){throw new CloudError("EXECUTION_LEASE_LOST");}};
    const progress=(p:Progress):Promise<void>=>{
      validateProgress(p);
      progressPending++;
      const work=progressChain.then(async()=>{
        if(closed||abort.signal.aborted)throw new CloudError("EXECUTION_LEASE_LOST");
        await tx(scope,async t=>{
        const r=await check(t,c);
        const current=(await rows<Attempt>(t,"exAttempts",[r.id])).find(x=>x.id===a.id)!;
        if(p.textChars<Number(current.text_chars)||p.reasoningChars<Number(current.reasoning_chars))throw new CloudError("CONTRACT_INVALID");
        if((p.toolCalls??0)<Number(current.tool_calls??0))throw new CloudError("CONTRACT_INVALID");
        const useful=p.hasData&&(p.textChars>Number(current.text_chars)||p.reasoningChars>Number(current.reasoning_chars)||(p.toolCalls??0)>Number(current.tool_calls??0));
        await rows(t,"exProgress",[a.id,p.textChars,p.reasoningChars,p.providerRequestId??null,useful,p.toolCalls??0]);
        if(useful){seen=true;lastData=now();}
        await record(t,r,"progress");
      });
      });
      const settled=work.finally(()=>{progressPending--;});
      progressChain=settled.catch(()=>{});
      return settled;
    };
    const bounded=<T>(work:()=>Promise<T>):Promise<T>=>new Promise((resolve,reject)=>{
      const stop=()=>reject(new CloudError("EXECUTION_LEASE_LOST"));
      if(abort.signal.aborted){stop();return;}
      monitoring=true;started=now();lastData=started;
      abort.signal.addEventListener("abort",stop,{once:true});
      Promise.resolve().then(work).then(resolve,reject).finally(()=>{monitoring=false;abort.signal.removeEventListener("abort",stop);});
    });
    try{
      await boundary(a.dispatch_state);
      let result:ProviderResult|undefined;
      const original=a.resumed_from_attempt_id;
      const request:ProviderRequest={attemptId:original??a.id,stepId:s.id,fingerprint:s.input_fingerprint,spec:s.artifact_contract,
        execution:{runId:c.run.id,projectId:c.run.project_id,currentAttemptId:a.id,fence:c.fence},
        ...(a.provider_request_ref?{providerRequestId:a.provider_request_ref}:{})};
      // A recovery-of-recovery keeps the first dispatched identity, never invents a new query key.
      if(original){
        const all=await tx(scope,t=>rows<Attempt>(t,"exAttempts",[c.run.id]));
        let origin=all.find(x=>x.id===original);const visited=new Set<string>();
        while(origin?.resumed_from_attempt_id){if(visited.has(origin.id)){throw new CloudError("CONTRACT_INVALID");}visited.add(origin.id);origin=all.find(x=>x.id===origin!.resumed_from_attempt_id);}
        if(origin)Object.assign(request,{attemptId:origin.id});
      }
      const decisions=await tx(scope,t=>rows(t,"exDecisions",[c.run.id]));
      const choice=decisions.find(x=>x.step_id===s.id)?.choice?.value;
      if(typeof choice==="string")Object.assign(request,{decision:choice});
      if(!a.result_artifact_id){
        if(c.recovery){
          await tx(scope,async t=>{await check(t,c);await hooks.validateInput?.(t,s.artifact_contract.input);});
          try{result=provider.querySupported?providerResult(await bounded(()=>provider.query(request,abort.signal,progress))):{kind:"unknown",code:"QUERY_UNAVAILABLE"};}
          catch(error){if(error instanceof CloudError&&error.code==='INPUT_STALE')throw error;result={kind:"unknown",code:abort.signal.aborted?"DATA_IDLE":"QUERY_UNKNOWN"};}
        }else{
          await tx(scope,async t=>{
            const r=await check(t,c);
            if(r.desired_state!=="running"||signal?.aborted)throw new CloudError("EXECUTION_STATE_INVALID");
            await phase(t,a,"dispatch_intent");await record(t,r,"dispatch_intent");
          });
          await boundary("dispatch_intent");
          await tx(scope,async t=>{const r=await check(t,c);if(r.desired_state!=="running"||signal?.aborted){throw new CloudError("EXECUTION_STATE_INVALID");}await hooks.validateInput?.(t,s.artifact_contract.input);});
          try{result=providerResult(await bounded(()=>provider.execute(request,progress,abort.signal)));}
          catch(error){if(error instanceof CloudError&&error.code==='INPUT_STALE')throw error;result={kind:"unknown",code:abort.signal.aborted?"DATA_IDLE":"TRANSPORT_UNKNOWN"};}
        }
        closed=true;await progressChain;
        if(signal?.aborted&&result.kind==="unknown")result={kind:"unknown",code:"EXECUTOR_STOPPED"};
        if(lost)throw new CloudError("EXECUTION_LEASE_LOST");
        if(result.kind!=="success"){
          await tx(scope,async t=>{
            const r=await check(t,c);let state:State;
            if(result!.kind==="needs_input"){
              const plan=await first(t,"exPlan",[r.current_plan_revision_id]);
              await insert(t,"human",r.project_id,{run_id:r.id,step_id:s.id,allowed_choices:result!.kind==="needs_input"?result!.choices:[],root_cause:"provider_decision",input_fingerprint:s.input_fingerprint,affected_set_manifest_id:plan!.input_manifest_id,status:"open"});
              state="needs_input";await phase(t,a,"prepared","failed",null,"INPUT_REQUIRED","known_failed");
              await rows(t,"exSetBudget",[request.attemptId,"released",null]);
            }else if(result!.kind==="deferred"){
              state="waiting_retry";await phase(t,a,"unknown","pending",null,result!.code,"not_sent");
            }else if(result!.kind==="authorization_required"||result!.kind==="waiting_capability"){
              state=result!.kind;await phase(t,a,"unknown","unknown",null,result!.code,"authorization");
              await rows(t,"exSetBudget",[request.attemptId,"unknown",null]);
            }else{
              const failure=result as Exclude<ProviderResult,{kind:"success"}|{kind:"needs_input"}>;
              const unknown=failure.kind==="unknown",attempts=await rows<Attempt>(t,"exAttempts",[r.id]);
              const count=attempts.filter(x=>x.step_id===s.id&&!x.resumed_from_attempt_id).length;
              state=unknown?"unknown_outcome":failure.kind==="not_sent"&&count<s.artifact_contract.maxAttempts?"waiting_retry":"failed";
              await phase(t,a,unknown?"unknown":a.dispatch_state,unknown?"unknown":"failed",null,
                /^[A-Z_]{1,64}$/.test(failure.code)?failure.code:"PROVIDER_FAILED",unknown?"unknown":failure.kind==="not_sent"?"not_sent":"known_failed");
              await rows(t,"exSetBudget",[request.attemptId,unknown?"unknown":failure.kind==="not_sent"?"released":"settled",null]);
            }
            const count=(await rows<Attempt>(t,"exAttempts",[r.id])).filter(x=>x.step_id===s.id&&!x.resumed_from_attempt_id).length;
            const when=state==="waiting_retry"?new Date(Date.now()+retryDelay(count,options.retryBaseMs,"retryAfterMs" in result!?Number(result.retryAfterMs):0)):null;
            await stepState(t,s,state,a.id,when);await rows(t,"exDispatch",[s.id,state==="waiting_retry"?"ready":"completed",when]);
            await rows(t,"exRelease",[s.id,owner,c.fence]);await derive(t,r);await record(t,r,"attempt_stopped");
          });return true;
        }
        const value=data(result.value,4194304),hash=digest(value);
        const large=new TextEncoder().encode(canonical(value)).length>32768;
        if(large&&!artifacts)throw new CloudError("CONTRACT_INVALID");
        const fileId=large?await artifacts!.save(await refreshed(scope),randomUUID(),value):null;
        await tx(scope,async t=>{
          const r=await check(t,c);
          const art=await insert<Artifact>(t,"artifact",r.project_id,{run_id:r.id,step_id:s.id,kind:"candidate",file_version_id:fileId,
            inline_result:large?null:value,sha256:hash,schema_version:2,origin_attempt_id:request.attemptId,reused_from_artifact_id:null});
          await phase(t,a,"result_durable","pending",art.id);
          await rows(t,"exSetBudget",[request.attemptId,"settled",result!.kind==="success"?result!.receipt:null]);
          await stepState(t,s,"verifying",a.id);await derive(t,r);await record(t,r,"result_durable");
        });
        await boundary("result_durable");
      }
      if(a.dispatch_state!=="verified"){
        const art=await tx(scope,async t=>(await rows<Artifact>(t,"exArtifacts",[c.run.id])).find(x=>x.id===a.result_artifact_id));
        const value=art?.inline_result??(art?.file_version_id&&artifacts?await artifacts.load(await refreshed(scope),art.file_version_id,art.sha256):null);
        if(!art||!value||digest(value)!==art.sha256)throw new CloudError("CONTRACT_INVALID");
        let verified=false;try{verified=registry[s.artifact_contract.kind]!.verify(value,s.artifact_contract)===true;}catch{verified=false;}
        if(!verified){
          await tx(scope,async t=>{
            const r=await check(t,c);await phase(t,a,"result_durable","pending",a.result_artifact_id,"VERIFY_FAILED","verification");
            await stepState(t,s,"failed");await rows(t,"exDispatch",[s.id,"completed",null]);await rows(t,"exRelease",[s.id,owner,c.fence]);
            await derive(t,r);await record(t,r,"verification_failed");
          });return true;
        }
        await tx(scope,async t=>{const r=await check(t,c);await phase(t,a,"verified");await record(t,r,"verified");});
        await boundary("verified");
      }
      const appliedArtifact=hooks.applyResult?await tx(scope,async t=>(await rows<Artifact>(t,'exArtifacts',[c.run.id])).find(x=>x.id===a.result_artifact_id)):undefined;
      const appliedValue=appliedArtifact?.inline_result??(appliedArtifact?.file_version_id&&artifacts?await artifacts.load(await refreshed(scope),appliedArtifact.file_version_id,appliedArtifact.sha256):null);
      if(hooks.applyResult&&(!appliedValue||digest(appliedValue)!==appliedArtifact?.sha256))throw new CloudError('CONTRACT_INVALID');
      await tx(scope,async t=>{
        const r=await check(t,c);
        await hooks.validateInput?.(t,s.artifact_contract.input);
        if(r.desired_state!=="running"){
          await stepState(t,s,r.desired_state);await rows(t,"exDispatch",[s.id,"paused",null]);await rows(t,"exRelease",[s.id,owner,c.fence]);
          await derive(t,r);await record(t,r,"control_settled");return;
        }
        const cp=(await rows(t,"exCheckpoints",[r.id])).find(x=>x.step_id===s.id);
        const adoption=!cp&&appliedValue?await hooks.applyResult?.(t,appliedValue,s.artifact_contract,r.id):undefined;
        if(adoption?.kind==='needs_input'){
          const plan=await first(t,'exPlan',[r.current_plan_revision_id]);
          await insert(t,'human',r.project_id,{run_id:r.id,step_id:s.id,allowed_choices:[...adoption.choices],root_cause:'domain_decision',input_fingerprint:s.input_fingerprint,affected_set_manifest_id:plan!.input_manifest_id,status:'open'});
          await phase(t,a,'verified','failed',a.result_artifact_id,'INPUT_REQUIRED','known_failed');
          await stepState(t,s,'needs_input');await rows(t,'exDispatch',[s.id,'completed',null]);await rows(t,'exRelease',[s.id,owner,c.fence]);await derive(t,r);await record(t,r,'domain_input_required');return;
        }
        if(!cp)await insert(t,"checkpoint",r.project_id,{run_id:r.id,step_id:s.id,artifact_id:a.result_artifact_id,input_fingerprint:s.input_fingerprint,
          verified_revision:a.rev,applied_revision:r.rev,fence:c.fence});
        await phase(t,a,"applied","succeeded");await stepState(t,s,"succeeded");await rows(t,"exDispatch",[s.id,"completed",null]);
        await rows(t,"exRelease",[s.id,owner,c.fence]);await derive(t,r);await record(t,r,"applied");
      });
      await boundary("applied");return true;
    }catch(error){
      if(error instanceof CloudError&&error.code==="INPUT_STALE"){
        await tx(scope,async t=>{
          const r=await check(t,c);await stepState(t,s,"stale");await rows(t,"exDispatch",[s.id,"paused",null]);
          await rows(t,"exRelease",[s.id,owner,c.fence]);r.control_reason="input_changed";await derive(t,r);await record(t,r,"input_stale");
        });return true;
      }
      if(error instanceof CloudError&&error.code==="AUTH_EXPIRED"){
        // A live service Scope may record the revoked Goal's stop state, but it
        // cannot adopt its result or bypass the Goal grant for another action.
        await tx(scope,async t=>{
          const r=await locked(t,c.run.id),lease=(await rows<Lease>(t,"exLeases",[r.id])).find(l=>l.step_id===s.id);
          if(!lease?.live||lease.fence!==c.fence||lease.owner_ref!==owner||r.current_plan_revision_id!==s.plan_revision_id)return;
          if(!["result_durable","verified","applied"].includes(a.dispatch_state))await phase(t,a,"unknown","unknown",null,"AUTH_EXPIRED","authorization");
          await stepState(t,s,"authorization_required");await rows(t,"exDispatch",[s.id,"paused",null]);
          await rows(t,"exRelease",[s.id,owner,c.fence]);await derive(t,r);await record(t,r,"authorization_required");
        }).catch(()=>{});
        return true;
      }
      if(error instanceof CloudError&&["EXECUTION_LEASE_LOST","AUTH_EXPIRED","SCOPE_INVALID","FORBIDDEN","PERSISTENCE_FAILED"].includes(error.code))return true;
      if(error instanceof CloudError&&error.code==="EXECUTION_STATE_INVALID"){
        await tx(scope,async t=>{const r=await check(t,c);await stepState(t,s,r.desired_state==="running"?"queued":r.desired_state);
          if(["prepared","dispatch_intent"].includes(a.dispatch_state)){await phase(t,a,a.dispatch_state,"failed",null,"NOT_DISPATCHED","not_sent");await rows(t,"exSetBudget",[a.id,"released",null]);}
          await rows(t,"exRelease",[s.id,owner,c.fence]);await derive(t,r);await record(t,r,"control_settled");});return true;
      }
      throw error;
    }finally{signal?.removeEventListener("abort",onStop);closed=true;stopped=true;clearInterval(interval);await progressChain;await renewal;}
  };
  return Object.freeze({tick,async run(scopes:()=>Promise<readonly Scope[]>,owner:string,signal:AbortSignal){
    while(!signal.aborted){
      const available=await scopes();
      for(const scope of available){if(signal.aborted){break;}await tick(scope,owner,signal);}
      if(signal.aborted)break;
      await new Promise<void>(resolve=>{const timer=setTimeout(()=>{signal.removeEventListener("abort",done);resolve();},options.pollMs);
        function done(){clearTimeout(timer);resolve();}signal.addEventListener("abort",done,{once:true});});
    }
  }});
}
