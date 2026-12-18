import { randomUUID } from "node:crypto";
import type { QueryResultRow } from "pg";
import type { Scope } from "../scope.js";
import { assertScope } from "../scope.js";
import type { PersistencePort, TransactionContext } from "../ports.js";
import { queryStatement } from "../persistence/session.js";
import { CloudError } from "../errors.js";
import {validateContentParent} from './parent.js';
import { data, digest, labels, parsePlan, parseExecutionCommand, revision, uuid, isTerminal,
  type Data, type Plan, type StepSpec, type Registry, type State, type Phase, type Outcome, type ExecutionCommand } from "./contracts.js";

export interface Run extends QueryResultRow {
  id:string; project_id:string; goal_id:string; parent_run_id:string|null; content_parent_run_id:string|null; current_plan_revision_id:string;
  desired_state:"running"|"paused"|"cancelled"; observed_state:State; active_slot:boolean; concurrency_key:string;
  control_reason:string|null; control_actor_ref:string|null; rev:string;
}
export interface Step extends QueryResultRow {
  id:string; run_id:string; plan_revision_id:string; status:State; current_attempt_id:string|null;
  input_fingerprint:string; artifact_contract:StepSpec; next_run_at:Date|null; rev:string;
}
export interface Attempt extends QueryResultRow {
  id:string; step_id:string; run_id:string; execution_fence:string; dispatch_state:Phase; outcome:Outcome;
  result_artifact_id:string|null; resumed_from_attempt_id:string|null; provider_request_ref:string|null;
  text_chars:string; reasoning_chars:string; last_model_data_at:Date|null; last_commit_at:Date|null;
  error_code:string|null; error_kind:string|null; rev:string;
}
export interface Authorization extends QueryResultRow {
  id:string; subject_kind:string; subject_ref:string; live:boolean; actions:Data; resources:Data;
  revoked_at:Date|null;policy_revision:string;
}
export interface Goal extends QueryResultRow { id:string; authorization_id:string; compilation_version_id:string; target:Data }
export interface Artifact extends QueryResultRow {
  id:string;step_id:string;run_id:string;inline_result:Data|null;file_version_id:string|null;sha256:string;
  origin_attempt_id:string|null;
}
export interface Lease extends QueryResultRow { step_id:string;owner_ref:string;fence:string;token:string;live:boolean;heartbeat_at:Date }
export interface Human extends QueryResultRow {id:string;run_id:string;step_id:string;allowed_choices:string[];status:string;input_fingerprint:string}
export interface Receipt extends QueryResultRow {id:string;request_hash:string;project_id:string;status:string;result_ref:Data}
export type Tx=TransactionContext;
export const sargs=(s:Scope)=>[s.tenantId,s.workspaceId,s.productId];
export async function rows<T extends QueryResultRow>(tx:Tx,key:string,values:readonly unknown[]=[]):Promise<T[]> {
  return (await queryStatement<T>(tx,key,values)).rows;
}
export async function first<T extends QueryResultRow>(tx:Tx,key:string,values:readonly unknown[]=[]):Promise<T|undefined>{
  return (await rows<T>(tx,key,values))[0];
}
export async function insert<T extends QueryResultRow>(tx:Tx,table:string,projectId:string,record:object):Promise<T>{
  const value={id:randomUUID(),tenant_id:tx.scope.tenantId,workspace_id:tx.scope.workspaceId,product_id:tx.scope.productId,
    org_id:tx.scope.orgId??null,project_id:projectId,...record};
  const result=await first<T>(tx,"exInsert_"+table,[JSON.stringify(value)]);
  if(!result)throw new CloudError("PERSISTENCE_FAILED");
  if(result.revision!==undefined)Object.assign(result,{rev:String(result.revision)});
  return result;
}
export async function locked(tx:Tx,id:string):Promise<Run>{
  const r=await first<Run>(tx,"exLockRun",[id]);if(!r){throw new CloudError("EXECUTION_NOT_FOUND");}return r;
}
export async function authorization(tx:Tx,r:Run,requireActor=false):Promise<Authorization>{
  const goal=await first<Goal>(tx,"exGoal",[r.goal_id]);
  const auth=goal&&await first<Authorization>(tx,"exReadGrant",[goal.authorization_id]);
  if(!auth?.live || requireActor&&(auth.subject_kind!==tx.scope.actor.kind||auth.subject_ref!==tx.scope.actor.id))
    throw new CloudError("AUTH_EXPIRED");
  return auth;
}
export async function stepState(tx:Tx,step:Step,state:State,attemptId=step.current_attempt_id,when:Date|null=null):Promise<void>{
  await rows(tx,"exUpdateStep",[step.id,state,when,attemptId]);step.status=state;step.current_attempt_id=attemptId;step.next_run_at=when;
}
export async function phase(tx:Tx,a:Attempt,state:Phase,outcome:Outcome=a.outcome,artifact=a.result_artifact_id,error:string|null=null,kind:string|null=null):Promise<void>{
  const updated=await first(tx,"exAttemptPhase",[a.id,state,outcome,artifact,error,kind]);
  a.rev=String(updated!.rev);a.dispatch_state=state;a.outcome=outcome;a.result_artifact_id=artifact;
}
export async function snapshot(tx:Tx,r:Run,sequence?:string):Promise<Data>{
  const steps=(await rows<Step>(tx,"exSteps",[r.id])).filter(x=>x.plan_revision_id===r.current_plan_revision_id);
  const attempts=await rows<Attempt>(tx,"exAttempts",[r.id]),leases=await rows<Lease>(tx,"exLeases",[r.id]);
  const goal=await first<Goal>(tx,"exGoal",[r.goal_id]),auth=goal&&await first<Authorization>(tx,"exReadGrant",[goal.authorization_id]);
  // State hints are identical for all projections. They never grant authority.
  const actions=r.observed_state==="cancelled" ? auth?.live?["restart"]:[] :
    isTerminal(r.observed_state) ? r.observed_state==="failed"&&auth?.live?["retrySelected","replan"]:[] :
    ["pause","cancel","resume",...(auth?.live?["replan",...(steps.some(s=>s.status==="needs_input")?["decide"]:[])]:[])];
  const latest=sequence??String((await first(tx,"exAllEvents",[r.id]))?.sequence??"0");
  const calls=await rows(tx,"exCalls",[r.id]);
  return data({schemaVersion:2,runId:r.id,parentRunId:r.parent_run_id,projectId:r.project_id,planRevisionId:r.current_plan_revision_id,
    revision:r.rev,sourceSequence:latest,desiredState:r.desired_state,state:r.observed_state,
    label:r.observed_state==="unknown_outcome"?labels.unknown_outcome:r.desired_state==="paused"&&r.observed_state!=="paused"?"正在暂停":r.desired_state==="cancelled"&&r.observed_state!=="cancelled"?"正在取消":labels[r.observed_state],
    reason:r.control_reason,stateActions:actions,observedAt:new Date().toISOString(),completed:steps.filter(x=>x.status==="succeeded").length,total:steps.length,
    requests:(await rows<Human>(tx,'exHumans',[r.id])).filter(h=>h.status==='open'&&steps.some(step=>step.id===h.step_id)).map(h=>({id:h.id,stepId:h.step_id,fingerprint:h.input_fingerprint,choices:h.allowed_choices})),
    calls:calls.map(c=>({id:c.id,stepId:c.step_id,provider:c.provider,operation:c.operation,status:c.status,requestId:c.request_ref,receipt:c.provider_receipt_ref??null,usageKnown:c.usage!==null,errorCode:c.error_code??null})),
    steps:steps.map(step=>{
      const a=attempts.find(x=>x.id===step.current_attempt_id),l=leases.find(x=>x.step_id===step.id);
      return {stepId:step.id,key:step.artifact_contract.key,state:step.status,nextRunAt:step.next_run_at?.toISOString()??null,
        attempt:a?{id:a.id,phase:a.dispatch_state,outcome:a.outcome,textChars:a.text_chars,reasoningChars:a.reasoning_chars,
          lastDataAt:a.last_model_data_at?.toISOString()??null,lastCommitAt:a.last_commit_at?.toISOString()??null,errorCode:a.error_code,toolCalls:a.tool_calls??"0"}:null,
        heartbeatAt:l?.heartbeat_at.toISOString()??null,leaseLive:l?.live??false};
    })});
}
export async function record(tx:Tx,r:Run,kind:string):Promise<Data>{
  const updated=await first<Run>(tx,"exUpdateRun",[r.id,r.current_plan_revision_id,r.desired_state,r.observed_state,r.active_slot,r.control_reason,r.control_actor_ref]);
  if(!updated){throw new CloudError("PERSISTENCE_FAILED");}Object.assign(r,updated);
  const last=await first(tx,"exAllEvents",[r.id]),seq=(BigInt(String(last?.sequence??"0"))+1n).toString();
  const safe=await snapshot(tx,r,seq);
  const event=await insert<{id:string}>(tx,"event",r.project_id,{run_id:r.id,sequence:seq,job_revision:r.rev,kind,payload_schema:2,safe_payload:safe,observed_at:new Date().toISOString()});
  await insert(tx,"outbox",r.project_id,{run_id:r.id,event_id:event.id,target_channel:"execution",status:"pending"});
  await rows(tx,"exProjection",[...sargs(tx.scope),r.project_id,r.id,seq,JSON.stringify(safe)]);
  return safe;
}
export async function derive(tx:Tx,r:Run):Promise<void>{
  const ss=(await rows<Step>(tx,"exSteps",[r.id])).filter(x=>x.plan_revision_id===r.current_plan_revision_id);
  const pending=ss.some(x=>["running","verifying","reconciling"].includes(x.status));
  if(r.desired_state!=="running"){
    if(ss.some(x=>x.status==="unknown_outcome")){r.observed_state="unknown_outcome";r.active_slot=true;return;}
    if(!pending){r.observed_state=r.desired_state;r.active_slot=r.desired_state==="paused";}
    return;
  }
  if(ss.every(x=>x.status==="succeeded")){r.observed_state="succeeded";r.active_slot=false;return;}
  const ready=ss.some(s=>s.status==="queued"&&s.artifact_contract.dependencies.every(k=>ss.some(d=>d.artifact_contract.key===k&&d.status==="succeeded")));
  const priority:State[]=["running","verifying","reconciling",...(ready?["queued" as State]:[]),"unknown_outcome","authorization_required","waiting_retry","needs_input","waiting_capability","failed","stale"];
  r.observed_state=priority.find(state=>ss.some(s=>s.status===state))??"queued";
  r.active_slot=!isTerminal(r.observed_state);
}
export async function makePlan(tx:Tx,r:Run,plan:Plan,sourceSteps:Step[]=[],sourceArtifacts:Artifact[]=[]):Promise<void>{
  const accepted=new Set<string>();
  for(const runId of new Set(sourceSteps.map(s=>s.run_id)))
    for(const cp of await rows(tx,"exCheckpoints",[runId]))accepted.add(String(cp.artifact_id));
  const manifest=await insert<{id:string}>(tx,"manifest",r.project_id,{schema_version:2,fingerprint:digest(plan),configuration:plan});
  const planRow=await insert<{id:string}>(tx,"plan",r.project_id,{run_id:r.id,revision_no:r.rev,input_manifest_id:manifest.id,plan_hash:digest(plan)});
  r.current_plan_revision_id=planRow.id;
  const ids=new Map<string,string>();
  for(const spec of plan.steps){
    const source=sourceSteps.find(s=>s.status==="succeeded"&&s.input_fingerprint===spec.fingerprint);
    const original=source&&sourceArtifacts.find(a=>a.step_id===source.id&&accepted.has(a.id));
    const id=randomUUID();ids.set(spec.key,id);
    const step=await insert<Step>(tx,"step",r.project_id,{id,run_id:r.id,plan_revision_id:planRow.id,kind:spec.kind,
      input_fingerprint:spec.fingerprint,status:original?"succeeded":"queued",artifact_contract:spec,next_run_at:null,
      handler_version:spec.handlerVersion,validator_version:spec.validatorVersion,current_attempt_id:null});
    if(original){
      const clone=await insert<Artifact>(tx,"artifact",r.project_id,{run_id:r.id,step_id:id,kind:"reused",inline_result:original.inline_result,
        file_version_id:original.file_version_id,sha256:original.sha256,schema_version:2,origin_attempt_id:null,reused_from_artifact_id:original.id});
      await insert(tx,"checkpoint",r.project_id,{run_id:r.id,step_id:id,artifact_id:clone.id,input_fingerprint:spec.fingerprint,verified_revision:r.rev,applied_revision:r.rev,fence:"1"});
    }
    await insert(tx,"dispatch",r.project_id,{run_id:r.id,step_id:step.id,next_run_at:new Date().toISOString(),pool_kind:"execution",claim_state:original?"completed":"ready"});
  }
  for(const spec of plan.steps)for(const dep of spec.dependencies)await insert(tx,"dependency",r.project_id,{run_id:r.id,plan_revision_id:planRow.id,step_id:ids.get(spec.key),depends_on_step_id:ids.get(dep)});
}
async function grant(tx:Tx,r:Run,maxUnits:number):Promise<void>{
  const previousGoal=await first<Goal>(tx,"exGoal",[r.goal_id]);
  const previous=previousGoal?.authorization_id?await first<Authorization>(tx,"exReadGrant",[previousGoal.authorization_id]):undefined;
  const auth=await insert<{id:string}>(tx,"authorization",r.project_id,{subject_kind:tx.scope.actor.kind,subject_ref:tx.scope.actor.id,
    requested_by_kind:tx.scope.requestedBy?.kind??null,requested_by_ref:tx.scope.requestedBy?.id??null,goal_id:r.goal_id,
    actions:{execute:true},resources:{...previous?.resources,maxUnits},policy_revision:tx.scope.authzRevision,expires_at:new Date(tx.scope.expiresAtMs).toISOString()});
  await rows(tx,"exSetAuthorization",[r.goal_id,auth.id]);
}
export function createExecutionRepository(persistence:PersistencePort,registry:Registry,hooks:{parentRunId?:string|undefined;accepted?(tx:Tx,run:Run):Promise<void>;beforeStart?(tx:Tx,plan:Plan):Promise<void>;beforeReplan?(tx:Tx,run:Run,command:ExecutionCommand):Promise<void>;beforeRetry?(tx:Tx,run:Run,command:ExecutionCommand):Promise<readonly string[]|void>}={}){
  const control=async(scope:Scope,value:unknown):Promise<Data>=>{
    assertScope(scope,"execution.control");const command=parseExecutionCommand(value);
    return persistence.transaction(scope,"execution.control",async tx=>{
      const input=command.payload,initial=command.operation==="start";
      const plan=initial?parsePlan(input,registry):undefined;
      let r=initial?undefined:await first<Run>(tx,"exReadRunUnlocked",[uuid(input.runId)]);
      if(!initial&&!r)throw new CloudError("EXECUTION_NOT_FOUND");
      const projectId=plan?.projectId??r!.project_id;
      if(!await first(tx,"exLockProject",[projectId]))throw new CloudError("EXECUTION_NOT_FOUND");
      if(r)r=await locked(tx,r.id);
      const hash=digest({operation:command.operation,expectedRevision:command.expectedRevision,payload:command.payload}),op="execution."+command.operation;
      await rows(tx,"exReceiptInsert",[...sargs(scope),projectId,scope.actor.kind,scope.actor.id,op,command.idempotencyKey,hash]);
      const receipt=await first<Receipt>(tx,"exReceipt",[scope.actor.kind,scope.actor.id,op,command.idempotencyKey]);
      if(!receipt||receipt.request_hash!==hash||receipt.project_id!==projectId)throw new CloudError("REVISION_CONFLICT");
      if(receipt.status==="succeeded")return data(receipt.result_ref);
      if(r&&r.rev!==command.expectedRevision || initial&&command.expectedRevision!=="0")throw new CloudError("REVISION_CONFLICT");
      if(initial){
        await hooks.beforeStart?.(tx,plan!);
        if(!await first(tx,"exVersion",[projectId,plan!.versionId]))throw new CloudError("EXECUTION_NOT_FOUND");
        if(hooks.parentRunId)await validateContentParent(tx,hooks.parentRunId,projectId,plan!.versionId);
        const key=digest([plan!.versionId,plan!.target]);
        r=await first<Run>(tx,"exActive",[projectId,key]);
        if(r){
          r=await locked(tx,r.id);
          if(hooks.parentRunId&&r.content_parent_run_id!==hooks.parentRunId)throw new CloudError('REVISION_CONFLICT');
          await authorization(tx,r,true);
          const existing=await first(tx,"exPlan",[r.current_plan_revision_id]);
          if(existing?.plan_hash!==digest(plan!))throw new CloudError("REVISION_CONFLICT");
        }else{
          const goal=await insert<Goal>(tx,"goal",projectId,{compilation_version_id:plan!.versionId,target:{name:plan!.target},automation_policy_revision:scope.authzRevision,authorization_id:null,status:"active"});
          r=await insert<Run>(tx,"run",projectId,{goal_id:goal.id,parent_run_id:null,content_parent_run_id:hooks.parentRunId??null,current_plan_revision_id:null,desired_state:"running",
            observed_state:"queued",concurrency_key:key,active_slot:true,control_reason:null,control_actor_ref:scope.actor.id});
          r.rev=String(r.revision);
          await grant(tx,r,plan!.maxUnits);await makePlan(tx,r,plan!);
        }
      }else{
        if(command.operation==='replan')await hooks.beforeReplan?.(tx,r!,command);
        const missingResults=command.operation==='retrySelected'?await hooks.beforeRetry?.(tx,r!,command):undefined;
        await mutate(tx,r!,command,receipt.id,registry,missingResults??[]);
      }
      await hooks.accepted?.(tx,r!);
      await derive(tx,r!);
      const result=await record(tx,r!,command.operation);
      await rows(tx,"exReceiptFinish",[receipt.id,JSON.stringify(result)]);
      return result;
    });
  };
  return Object.freeze({
    control,
    async read(scope:Scope,runId:string){uuid(runId);return persistence.transaction(scope,"execution.read",async tx=>{
      const r=await first<Run>(tx,"exReadRun",[runId]);if(!r){throw new CloudError("EXECUTION_NOT_FOUND");}return snapshot(tx,r);
    });},
    async events(scope:Scope,runId:string,cursor:{runId:string;sequence:string}){
      uuid(runId);if(cursor.runId!==runId){throw new CloudError("CONTRACT_INVALID");}revision(cursor.sequence);
      return persistence.transaction(scope,"execution.read",async tx=>{
        if(!await first(tx,"exReadRun",[runId]))throw new CloudError("EXECUTION_NOT_FOUND");
        return rows(tx,"exEvents",[runId,cursor.sequence]);
      });
    },
    publishOne(scope:Scope,owner:string,ttlMs:number,send:(event:Data)=>Promise<void>){
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(owner)||!Number.isInteger(ttlMs)||ttlMs<100||ttlMs>60000)throw new CloudError("CONTRACT_INVALID");
      return (async()=>{
        const entry=await persistence.transaction(scope,"execution.work",tx=>first(tx,"exOutboxClaim",[owner,ttlMs]));
        if(!entry)return false;
        const event=await persistence.transaction(scope,"execution.read",async tx=>{
          return first(tx,"exEvent",[entry.event_id]);
        });
        if(!event){throw new CloudError("PERSISTENCE_FAILED");}await send(data(event.safe_payload));
        await persistence.transaction(scope,"execution.work",async tx=>{
          if(!(await rows(tx,"exOutboxAck",[entry.id,owner,String(entry.revision)])).length)throw new CloudError("EXECUTION_LEASE_LOST");
        });return true;
      })();
    },
  });
}
async function mutate(tx:Tx,r:Run,c:ExecutionCommand,receiptId:string,registry:Registry,missingResults:readonly string[]):Promise<void>{
  const p=c.payload,scope=tx.scope,goal=(await first<Goal>(tx,"exGoal",[r.goal_id]))!;
  const auth=await first<Authorization>(tx,"exReadGrant",[goal.authorization_id]);
  if(!auth||auth.subject_kind!==scope.actor.kind||auth.subject_ref!==scope.actor.id)throw new CloudError("FORBIDDEN");
  const steps=await rows<Step>(tx,"exSteps",[r.id]),current=steps.filter(s=>s.plan_revision_id===r.current_plan_revision_id);
  const allowed=()=>{if(isTerminal(r.observed_state)){throw new CloudError("EXECUTION_STATE_INVALID");}};
  const reacquire=async()=>{
    if(await first<Run>(tx,"exActive",[r.project_id,r.concurrency_key]).then(x=>x&&x.id!==r.id))throw new CloudError("REVISION_CONFLICT");
    r.active_slot=true;
  };
  if(c.operation==="pause"||c.operation==="cancel"){
    allowed();r.desired_state=c.operation==="pause"?"paused":"cancelled";r.control_reason=c.operation==="pause"?"user_pause":"user_cancel";r.control_actor_ref=scope.actor.id;
    for(const s of current)if(!["succeeded","running","verifying","reconciling"].includes(s.status)){
      if(s.status==="unknown_outcome"&&c.operation==="cancel"){
        await stepState(tx,s,"reconciling");await rows(tx,"exDispatch",[s.id,"ready",null]);continue;
      }
      await stepState(tx,s,r.desired_state);await rows(tx,"exDispatch",[s.id,"paused",null]);
    }
  }else if(c.operation==="resume"){
    allowed();await reacquire();
    if(auth.revoked_at&&scope.authzRevision<=Number(auth.policy_revision))throw new CloudError("FORBIDDEN");
    if(!auth.live){await grant(tx,r,Number(auth.resources.maxUnits));}
    r.desired_state="running";r.control_reason=null;
    for(const s of current)if(["paused","authorization_required","unknown_outcome","waiting_capability"].includes(s.status)){await stepState(tx,s,"queued");await rows(tx,"exDispatch",[s.id,"ready",null]);}
  }else if(c.operation==="retrySelected"){
    const selected=p.stepIds;if(!Array.isArray(selected)||!selected.length||selected.length>32||new Set(selected).size!==selected.length)throw new CloudError("CONTRACT_INVALID");
    if(r.desired_state!=="running"||!auth.live){throw new CloudError("EXECUTION_STATE_INVALID");}await reacquire();
    for(const id of selected){
      const s=current.find(x=>x.id===uuid(id));
      const regenerate=s?.status==="unknown_outcome"&&missingResults.includes(s.id);
      if(!s||s.status!=="failed"&&!regenerate)throw new CloudError("EXECUTION_STATE_INVALID");
      const attempts=(await rows<Attempt>(tx,"exAttempts",[r.id])).filter(a=>a.step_id===s.id);
      if(attempts.filter(a=>a.error_kind==="verification").length>=3)throw new CloudError("EXECUTION_STATE_INVALID");
      await stepState(tx,s,"queued",regenerate?null:s.current_attempt_id);
      await rows(tx,"exDispatch",[s.id,"ready",null]);
    }
    if(missingResults.length){
      r.control_reason="writing_regenerate";r.control_actor_ref=scope.actor.id;
    }
  }else if(c.operation==="restart"){
    if(r.observed_state!=="cancelled"||!auth.live)throw new CloudError("EXECUTION_STATE_INVALID");
    const planRow=(await first(tx,"exPlan",[r.current_plan_revision_id]))!;
    const plan=parsePlan(planRow.configuration,registry);
    if(await first(tx,"exActive",[r.project_id,r.concurrency_key]))throw new CloudError("REVISION_CONFLICT");
    const next=await insert<Run>(tx,"run",r.project_id,{goal_id:r.goal_id,parent_run_id:r.id,content_parent_run_id:r.content_parent_run_id,current_plan_revision_id:null,
      desired_state:"running",observed_state:"queued",concurrency_key:r.concurrency_key,active_slot:true,control_reason:"user_restart",control_actor_ref:scope.actor.id});
    next.rev=String(next.revision);await makePlan(tx,next,plan,current,await rows<Artifact>(tx,"exArtifacts",[r.id]));Object.assign(r,next);
  }else if(c.operation==="replan"){
    if(r.observed_state==="cancelled"||!auth.live){throw new CloudError("EXECUTION_STATE_INVALID");}await reacquire();
    const plan=parsePlan(p.plan,registry);
    if(plan.projectId!==r.project_id||plan.versionId!==goal.compilation_version_id||plan.target!==goal.target.name||plan.maxUnits!==Number(auth.resources.maxUnits))throw new CloudError("SCOPE_MISMATCH");
    const arts=await rows<Artifact>(tx,"exArtifacts",[r.id]);
    await makePlan(tx,r,plan,current,arts);r.desired_state="running";r.control_reason=null;
    for(const s of current)if(s.status!=="succeeded"){await stepState(tx,s,"stale");await rows(tx,"exDispatch",[s.id,"completed",null]);}
  }else if(c.operation==="decide"){
    allowed();if(!auth.live)throw new CloudError("AUTH_EXPIRED");
    const h=(await rows<Human>(tx,"exHumans",[r.id])).find(x=>x.id===uuid(p.requestId));
    const s=current.find(x=>x.id===h?.step_id&&x.input_fingerprint===p.fingerprint&&x.status==="needs_input");
    if(!h||!s||h.status!=="open"||h.input_fingerprint!==p.fingerprint||!h.allowed_choices.includes(String(p.choice)))throw new CloudError("REVISION_CONFLICT");
    await insert(tx,"decision",r.project_id,{run_id:r.id,human_request_id:h.id,actor_kind:scope.actor.kind,actor_ref:scope.actor.id,
      policy_revision:null,authorization_id:auth.id,choice:{value:p.choice},basis_fingerprint:p.fingerprint,command_receipt_id:receiptId});
    await rows(tx,"exHumanAnswer",[h.id,"answered"]);await stepState(tx,s,p.choice==="stop"?"failed":"queued");
    await rows(tx,"exDispatch",[s.id,p.choice==="stop"?"completed":"ready",null]);
  }else throw new CloudError("CONTRACT_INVALID");
}
