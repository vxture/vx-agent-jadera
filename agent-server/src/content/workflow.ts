import {randomUUID} from 'node:crypto';
import type {PersistencePort,TransactionContext} from '../ports.js';
import type {Scope} from '../scope.js';
import {CloudError,TransactionRollbackConflict,errorEnvelope} from '../errors.js';
import {data,digest,parseExecutionCommand,type Data,type Provider,type ProviderResult,type Registry} from '../execution/contracts.js';
import {createExecutionRepository,first,insert,rows,type Run,type Goal,type Step} from '../execution/repository.js';
import {createExecutionWorker,type WorkerOptions} from '../execution/worker.js';
import {CONTENT_TARGET} from '../execution/parent.js';
import {createTenderWorkflow} from '../tender/workflow.js';
import {METHOD} from '../tender/rules.js';
import {createWritingWorkflow,writingBudget,type WritingBudget} from '../writing/workflow.js';
import {createDeliveryWorkflow} from '../delivery/workflow.js';
import {renderFingerprint} from '../delivery/contracts.js';
import {createFileService} from '../files/service.js';
import {navigationFacts,type NavigationTiming} from './navigation.js';
import type {CapabilityServices} from '../capabilities/provider.js';
import {tenderCommand,tenderContext} from '../tender/service.js';
import {createExecutionArtifactStore} from '../execution/artifacts.js';

const kinds=['content_analysis','content_writing','content_delivery'];
const activeStates=['queued','running','verifying','waiting_retry','reconciling'];
type BackgroundWork='active'|'analysis'|'writing'|'draft';
export const contentRegistry:Registry=Object.freeze(Object.fromEntries(kinds.map(kind=>[kind,{version:'1',validatorVersion:'1',verify:(value:Data)=>value.contract==='jadera-content-1'&&value.kind===kind}])));
export interface ContentBudget {calls:number;input:number;output:number;providers:{atlas:number;runos:number}}
export function contentBudget(raw:unknown):ContentBudget{
 const b=data(raw),p=data(b.providers);
 if(![b.calls,b.input,b.output,p.atlas,p.runos].every(n=>Number.isSafeInteger(n)&&Number(n)>=0)||Number(b.calls)<1||Number(b.calls)>1000||Number(b.input)>16777216||Number(b.output)>1048576||Number(p.atlas)+Number(p.runos)!==Number(b.calls))throw new CloudError('CONTRACT_INVALID');
 return {calls:Number(b.calls),input:Number(b.input),output:Number(b.output),providers:{atlas:Number(p.atlas),runos:Number(p.runos)}};
}
export function createContentWorkflow(options:{persistence:PersistencePort;files:ReturnType<typeof createFileService>;getScope:()=>Promise<Scope>;services:CapabilityServices;endpointCode:string;providerVersion:string;purpose:'business'|'acceptance';budget:ContentBudget;writingBudget?:WritingBudget;authorizeCost:()=>Promise<void>;worker?:WorkerOptions;boundary?:(phase:string,attemptId:string)=>Promise<void>}){
 const {persistence,files,getScope}=options,budget=contentBudget(options.budget),store=createExecutionArtifactStore(files);
 const stages=(parentRunId?:string)=>{
  const parent=parentRunId?{parentRunId}:{};
  return {
   tender:createTenderWorkflow({...options,...parent,authorizeCost:async provider=>{
    if(provider==='atlas')await options.authorizeCost();
   }}),
   writing:createWritingWorkflow({...options,...parent,budget:options.writingBudget??writingBudget}),
   delivery:createDeliveryWorkflow({persistence,files,getScope,...parent,...(options.worker?{worker:options.worker}:{})}),
  };
 };
 const command=(payload:Data,expectedRevision='0',key=digest(payload))=>({schemaVersion:1,requestId:key,idempotencyKey:key,expectedRevision,payload});
 const registry=createExecutionRepository(persistence,contentRegistry,{beforeStart:async(t,plan)=>{
  const previous=await first<Run>(t,'exContentLatest',[plan.projectId,plan.versionId,t.scope.actor.kind,t.scope.actor.id]);
  if(previous&&!previous.active_slot)throw new CloudError('EXECUTION_STATE_INVALID');
 },beforeReplan:async(t,r,cmd)=>{
  const refresh=await inputRefresh(t,r);
  if(!refresh?.allowed)throw new CloudError('EXECUTION_STATE_INVALID');
  const goal=(await first<Goal>(t,'exGoal',[r.goal_id]))!,context=await tenderContext(t,r.project_id,goal.compilation_version_id);
  const steps=data(cmd.payload.plan).steps;
  if(!Array.isArray(steps)||steps.some(step=>data(data(step).input).bindingHash!==digest(context.binding)))throw new CloudError('INPUT_STALE');
  await renew(t,r.id);
 },accepted:async(t,r)=>{
  const goal=(await first<Goal>(t,'exGoal',[r.goal_id]))!,grant=(await first(t,'exReadGrant',[goal.authorization_id]))!;
  if(grant.resources.contentBudget!==undefined){if(grant.resources.contentPolicyRevision!==options.providerVersion||digest(grant.resources.contentBudget)!==digest(budget))throw new CloudError('REVISION_CONFLICT');return;}
  const a=await insert(t,'authorization',r.project_id,{goal_id:goal.id,subject_kind:grant.subject_kind,subject_ref:grant.subject_ref,requested_by_kind:grant.requested_by_kind,requested_by_ref:grant.requested_by_ref,actions:grant.actions,resources:{...grant.resources,contentBudget:budget,contentPolicyRevision:options.providerVersion},policy_revision:t.scope.authzRevision,expires_at:grant.expires_at.toISOString()});
  await rows(t,'exSetAuthorization',[goal.id,a.id]);
 }});
 const roots=async(s:Scope)=>persistence.transaction(s,'execution.read',t=>rows<Run&{compilation_version_id:string}>(t,'exContentRoots',[s.actor.kind,s.actor.id]));
 const latest=async(s:Scope,pid:string,vid:string)=>persistence.transaction(s,'execution.read',t=>first<Run&{compilation_version_id:string}>(t,'exContentLatest',[pid,vid,s.actor.kind,s.actor.id]));
 async function inputRefresh(t:TransactionContext,root:Run){
  if(root.observed_state!=='stale')return null;
  const blocked=(reason:string)=>({allowed:false,reason});
  if(root.desired_state==='cancelled')return blocked('原任务已停止，请先核对原任务。');
  const goal=(await first<Goal>(t,'exGoal',[root.goal_id]))!,grant=await first(t,'exReadGrant',[goal.authorization_id]);
  if(!grant||grant.revoked_at||grant.subject_kind!==t.scope.actor.kind||grant.subject_ref!==t.scope.actor.id)return blocked('原任务的执行授权不可用，请核对权限。');
  const children=await rows<Run>(t,'exContentChildren',[root.id]);
  for(const run of [root,...children]){
   if((await rows(t,'exLeases',[run.id])).some(lease=>lease.live)||
    (await rows(t,'exCalls',[run.id])).some(call=>['prepared','sent','unknown'].includes(String(call.status))))return blocked('原调用仍在结束或核对结果，确认前不能重复执行。');
   if(run.id!==root.id&&(run.active_slot||run.desired_state==='cancelled'))return blocked('原阶段任务尚未结束或已停止，请先核对原任务。');
  }
  return {allowed:true,reason:root.desired_state==='paused'?'原任务已暂停。点击后按当前依据恢复编制，已有记录和累计用量保留。':'按当前依据重新解读，已有记录和累计用量保留。'};
 }
 async function renew(t:TransactionContext,runId:string){
  const run=(await first<Run>(t,'exReadRun',[runId]))!,goal=(await first<Goal>(t,'exGoal',[run.goal_id]))!,a=(await first(t,'exReadGrant',[goal.authorization_id]))!;
  if(a.revoked_at||a.subject_kind!==t.scope.actor.kind||a.subject_ref!==t.scope.actor.id)throw new CloudError('FORBIDDEN');
  if(a.expires_at.getTime()>=Math.min(t.scope.expiresAtMs,Date.now()+10000))return;
  const next=await insert(t,'authorization',run.project_id,{goal_id:goal.id,subject_kind:a.subject_kind,subject_ref:a.subject_ref,requested_by_kind:a.requested_by_kind,requested_by_ref:a.requested_by_ref,actions:a.actions,resources:a.resources,policy_revision:t.scope.authzRevision,expires_at:new Date(t.scope.expiresAtMs).toISOString()});await rows(t,'exSetAuthorization',[goal.id,next.id]);
 }
 const wait=(state:string):ProviderResult=>activeStates.includes(state)?{kind:'deferred',code:'CONTENT_STAGE_RUNNING',retryAfterMs:1000}:{kind:'needs_input',choices:['continue','stop']};
 const inputRequests=(view:Awaited<ReturnType<ReturnType<typeof stages>['writing']['read']>>)=>{
  const result=view.allEvidenceRequests.map(r=>({...r,kind:r.kind}));
  for(const issue of view.tender.issues.filter(i=>!i.decision_id||i.resolution_kind==='deferred'))result.push({key:'issue-'+String(issue.rootHash??issue.root_key),kind:'decision',title:String(issue.title),reason:issue.resolution_kind==='deferred'?'此事项保留待补；技术部分可继续，交付前需核对。':String(issue.detail),requirements:[],units:[]});
  for(const waiting of view.fullWaiting)for(const reason of waiting.reasons){const existing=result.find(r=>r.reason===reason);if(existing){if(!existing.units.includes(waiting.key))existing.units.push(waiting.key);continue;}result.push({key:digest({kind:'input',reason}),kind:'input',title:'待核对资料或决定',reason,requirements:[],units:[waiting.key]});}
  const grouped=new Map<string,typeof result[number]>();
  for(const request of result){const existing=grouped.get(request.key);if(!existing){grouped.set(request.key,{...request,requirements:[...request.requirements],units:[...request.units]});continue;}existing.requirements=[...new Set([...existing.requirements,...request.requirements])];existing.units=[...new Set([...existing.units,...request.units])];}
  return [...grouped.values()];
 };
 async function analysisContinuation(s:Scope,root:Run&{compilation_version_id:string}){
  if(root.desired_state!=='running'||root.observed_state!=='needs_input')return null;
  const e=await registry.read(s,root.id),steps=Array.isArray(e.steps)?e.steps.map(v=>data(v)):[],requests=Array.isArray(e.requests)?e.requests.map(v=>data(v)):[];
  const parentRequest=requests.find(q=>steps.some(step=>step.stepId===q.stepId&&step.key==='content_analysis'));if(!parentRequest)return null;
  const w=stages(root.id),view=await w.tender.read(root.project_id,root.compilation_version_id),child=view.execution;
  if(view.stale||!view.workflow?.policy.autoConfirm||!view.workflow.policy.autoPlan||view.issues.some(i=>!i.decision_id)||!child||!['needs_input','queued','running','verifying','waiting_retry','succeeded'].includes(String(child.state)))return null;
  // An explicitly retried child can complete without creating a business choice.
  if(child.state!=='succeeded'&&!view.issues.some(i=>i.resolution_kind==='selection'))return null;
  const calls=Array.isArray(child.calls)?child.calls.map(v=>data(v)):[],childSteps=Array.isArray(child.steps)?child.steps.map(v=>data(v)):[],childRequests=Array.isArray(child.requests)?child.requests.map(v=>data(v)):[];
  if(calls.some(c=>c.status!=='succeeded')||childSteps.some(step=>['failed','unknown_outcome','authorization_required','reconciling'].includes(String(step.state))))return null;
  const q=childRequests.find(q=>childSteps.some(step=>step.stepId===q.stepId&&step.key==='tender_confirm'&&step.state==='needs_input'));if(child.state==='needs_input'&&(!q||!Array.isArray(q.choices)||!q.choices.includes('confirm')))return null;
  const linked=await persistence.transaction(s,'execution.read',t=>first<Run>(t,'exReadRunUnlocked',[String(child.runId)]));if(linked?.content_parent_run_id!==root.id||linked.desired_state!=='running')return null;
  return {q, e, child, w, parentRequest, view};
 }
 async function continueAfterChoices(s:Scope,root:Run&{compilation_version_id:string}){
  const ready=await analysisContinuation(s,root);
  if(!ready)return false;
  const {q,e,child,w,parentRequest,view}=ready;
  await persistence.transaction(s,'execution.control',async t=>{
   const run=(await first<Run>(t,'exReadRun',[root.id]))!,plan=(await first(t,'exPlan',[run.current_plan_revision_id]))!,specs=data(plan.configuration).steps;
   if(!Array.isArray(specs)||digest(view.binding)!==data(data(specs[0]).input).bindingHash)throw new CloudError('INPUT_STALE');await renew(t,root.id);
  });
  const key='content-choice-'+digest({parent:root.id,request:parentRequest.id,revision:view.workflow!.rev});
  if(q)await w.tender.control(root.project_id,root.compilation_version_id,{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:child.revision,operation:'decide',payload:{runId:child.runId,requestId:q.id,fingerprint:q.fingerprint,choice:'confirm'}});
  await registry.control(s,parseExecutionCommand({schemaVersion:2,requestId:key+'-parent',idempotencyKey:key+'-parent',expectedRevision:e.revision,operation:'decide',payload:{runId:root.id,requestId:parentRequest.id,fingerprint:parentRequest.fingerprint,choice:'continue'}}));return true;
 }
 // A confirmed fact may unlock work under the existing authorization. This
 // answers only the technical wait, never a tender choice or unknown call.
 async function evidenceContinuation(s:Scope,root:Run&{compilation_version_id:string}){
  if(root.desired_state!=='running'||root.observed_state!=='needs_input')return null;
  const e=await registry.read(s,root.id),steps=Array.isArray(e.steps)?e.steps.map(v=>data(v)):[],requests=Array.isArray(e.requests)?e.requests.map(v=>data(v)):[],q=requests.find(r=>steps.some(step=>step.stepId===r.stepId&&step.key==='content_writing'));
  if(!q)return null;
  const writing=stages(root.id).writing,view=await writing.read(root.project_id,root.compilation_version_id);
  if(!view.workflow||view.tender.stale)return null;
  if(await writing.canRefreshSourceEvidence(root.project_id,root.compilation_version_id,view))return {e,q,view};
  const repair=await writing.parkedSourceClaimRepair(root.project_id,root.compilation_version_id,view);
  if(repair)return {e,q,view,repair};
  if(view.workflow.status==='completed'&&view.execution?.state==='succeeded'&&inputRequests(view).length===0){
   const child=await persistence.transaction(s,'execution.read',t=>first<Run>(t,'exReadRunUnlocked',[String(view.execution!.runId)]));
   if(child?.content_parent_run_id===root.id&&child.desired_state==='running'&&
      (await writing.service.exportHandoff(s,root.project_id,root.compilation_version_id)).ready)return {e,q,view};
  }
  if(view.workflow.status!=='ready'||view.workflow.handoff_hash===view.handoff.hash)return null;
  const pending=view.allUnits.some(u=>view.fullHandoff.preflight.some(p=>p.key===u.logicalKey&&p.state==='writable')&&!view.adoptions.some(a=>a.unit_key===u.key&&a.input_fingerprint===u.fingerprint));
  if(!pending)return null;
  const children=await persistence.transaction(s,'execution.read',t=>rows<Run&{target_name:string}>(t,'exContentChildren',[root.id]));
  for(const child of children){
   const snapshot=await registry.read(s,child.id);
   const expiredDraft=child.target_name.startsWith('delivery-')&&snapshot.state==='stale';
   if(!expiredDraft&&!['succeeded','needs_input'].includes(String(snapshot.state))||!Array.isArray(snapshot.calls)||snapshot.calls.map(v=>data(v)).some(c=>c.status!=='succeeded')||!Array.isArray(snapshot.steps)||snapshot.steps.map(v=>data(v)).some(step=>['failed','unknown_outcome','reconciling','authorization_required'].includes(String(step.state))))return null;
  }
  return {e,q,view};
 }
 async function continueAfterEvidence(s:Scope,root:Run&{compilation_version_id:string}){
  const ready=await evidenceContinuation(s,root);if(!ready)return false;const {e,q,view}=ready;
  await persistence.transaction(s,'execution.control',async t=>{
   const run=(await first<Run>(t,'exReadRun',[root.id]))!,plan=(await first(t,'exPlan',[run.current_plan_revision_id]))!;
   const specs=data(plan.configuration).steps;if(!Array.isArray(specs)||!specs.length)throw new CloudError('INPUT_STALE');
   const bindingHash=data(data(specs[0]).input).bindingHash;
   if(digest(view.tender.binding)!==bindingHash)throw new CloudError('INPUT_STALE');
   await renew(t,root.id);
  });
  const key='content-evidence-'+digest({run:root.id,request:q.id,handoff:view.handoff.hash});
  try{
   if('repair' in ready)await ready.repair();
   else await registry.control(s,parseExecutionCommand({schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:e.revision,operation:'decide',payload:{runId:root.id,requestId:q.id,fingerprint:q.fingerprint,choice:'continue'}}));
   return true;
  }
  catch(error){if(error instanceof CloudError&&error.code==='REVISION_CONFLICT')return false;throw error;}
 }
 async function partialMarkdown(s:Scope,root:Run&{compilation_version_id:string}){
  if(root.observed_state!=='needs_input'||root.desired_state!=='running')return null;
  const pid=root.project_id,vid=root.compilation_version_id,w=stages(root.id);
  const writing=await w.writing.read(pid,vid);
  if(writing.execution?.state!=='needs_input'||writing.execution.desiredState!=='running'||writing.workflow?.status==='ready'||
     !writing.chapters.some(chapter=>chapter.status==='adopted'&&chapter.current_revision_id))return null;
  const plan=await persistence.transaction(s,'execution.read',async t=>{
   const child=await first<Run>(t,'exReadRunUnlocked',[String(writing.execution!.runId)]);
   if(child?.content_parent_run_id!==root.id||child.desired_state!=='running')return null;
   const childSteps=(await rows<Step>(t,'exSteps',[child.id])).filter(step=>step.plan_revision_id===child.current_plan_revision_id);
   const awaitingAdoption=childSteps.some(step=>step.kind==='writing_adopt'&&step.status==='needs_input');
   // Retained chapters and a recovered chapter can be packaged while the whole manuscript waits.
   const repairedAndWaiting=childSteps.some(step=>step.kind==='writing_global'&&step.status==='needs_input')&&
    childSteps.some(step=>step.kind==='writing_repair'&&step.status==='succeeded'&&step.artifact_contract.input.resumedSourceClaimRepair===true);
   if(!awaitingAdoption&&!repairedAndWaiting)return null;
   return first(t,'exPlan',[root.current_plan_revision_id]);
  });
  const steps=plan&&data(plan.configuration).steps;
  if(!Array.isArray(steps)||!steps.length||data(data(steps[0]).input).bindingHash!==digest(writing.tender.binding))return null;
  try{
   const preview=await w.delivery.service.preview(s,pid,vid,'draft','md');
   if(!preview.canAssemble||await w.delivery.service.hasScheduledMarkdown(s,pid,vid,preview.fingerprint))return null;
   return {delivery:w.delivery,pid,vid,fingerprint:preview.fingerprint};
  }catch(error){
   if(error instanceof CloudError&&['INPUT_STALE','PROJECT_READ_ONLY'].includes(error.code))return null;
   throw error;
  }
 }
 async function queuePartialMarkdown(s:Scope,root:Run&{compilation_version_id:string}){
  const draft=await partialMarkdown(s,root);
  if(!draft)return false;
  try{
   await draft.delivery.start(draft.pid,draft.vid,command(data({mode:'draft',formats:['md'],fingerprint:draft.fingerprint})));
   return true;
  }catch(error){
   if(error instanceof CloudError&&['INPUT_STALE','PROJECT_READ_ONLY','EXECUTION_STATE_INVALID'].includes(error.code))return false;
   throw error;
  }
 }
 async function backgroundWork(s:Scope,root:Run&{compilation_version_id:string},children:Run[]):Promise<BackgroundWork|null>{
  if(!root.active_slot||root.desired_state!=='running')return null;
  if(activeStates.includes(root.observed_state)||children.some(child=>child.active_slot&&child.desired_state==='running'&&activeStates.includes(child.observed_state)))return 'active';
  if(root.observed_state!=='needs_input')return null;
  if(await analysisContinuation(s,root))return 'analysis';
  if(await evidenceContinuation(s,root))return 'writing';
  if(await partialMarkdown(s,root))return 'draft';
  return null;
 }
 const execute:Provider['execute']=async(request,progress,signal)=>{
  try{
   signal.throwIfAborted();const s=await getScope(),pid=String(request.spec.input.projectId),vid=String(request.spec.input.versionId),parent=request.execution!.runId,w=stages(parent);
   const current=await w.tender.read(pid,vid);
   if(digest(current.binding)!==request.spec.input.bindingHash)throw new CloudError('INPUT_STALE');
   let receipt:Data;
   if(request.spec.kind==='content_analysis'){
    if(!current.baseline||current.stale||!current.nodes.length){
     const child=current.execution&&current.execution.state!=='stale'?current.execution:await w.tender.start(pid,vid,{method:METHOD,autoConfirm:true,autoPlan:true},current.workflow?.rev??'0');
     if(child.state!=='succeeded')return wait(String(child.state));
     const refreshed=await w.tender.read(pid,vid);if(!refreshed.baseline||refreshed.stale||!refreshed.nodes.length)return {kind:'needs_input',choices:['continue','stop']};
    }
    const view=await w.tender.read(pid,vid);receipt=data({baselineId:view.baseline!.id,outlineId:view.workflow!.outline_revision_id,fingerprint:view.fingerprint,childRunId:view.execution?.runId??null});
   }else if(request.spec.kind==='content_writing'){
    let view=await w.writing.read(pid,vid);
    const ready=view.fullHandoff.preflight.filter(p=>p.state==='writable').map(p=>p.key);
    if(!ready.length)return {kind:'needs_input',choices:['continue','stop']};
    if(!view.workflow||view.workflow.status!=='completed'||view.workflow.policy.chapterKeys?.length||view.workflow.handoff_hash!==view.handoff.hash){
     if(view.workflow?.policy.chapterKeys?.length&&view.execution?.state==='succeeded'){await w.writing.start(pid,vid,command(data({autoAdopt:true,chapterKeys:[],handoffHash:view.handoff.hash}),view.workflow.rev,'content-expand-'+digest({parent,handoff:view.fullHandoff.hash})));view=await w.writing.read(pid,vid);}
     if(!view.workflow?.run_id){await w.writing.start(pid,vid,command(data({autoAdopt:true,chapterKeys:[],handoffHash:view.handoff.hash}),view.workflow?.rev??'0','content-write-'+digest({parent,handoff:view.handoff.hash})));view=await w.writing.read(pid,vid);}
     if(view.execution&&['needs_input','stale','failed'].includes(String(view.execution.state))&&view.workflow?.handoff_hash!==view.handoff.hash){
      await w.writing.start(pid,vid,command(data({autoAdopt:true,chapterKeys:[],handoffHash:view.handoff.hash}),view.workflow?.rev??'0','content-refresh-'+digest({parent,handoff:view.handoff.hash})));
      view=await w.writing.read(pid,vid);
     }
     if(view.execution?.state!=='succeeded'){
      if(view.execution?.state==='needs_input'&&view.chapters.some(c=>c.current_revision_id)){
       const preview=await w.delivery.service.preview(s,pid,vid,'draft','md');if(preview.canAssemble)await w.delivery.start(pid,vid,command(data({mode:'draft',formats:['md'],fingerprint:preview.fingerprint})));
      }
      return wait(String(view.execution?.state));
     }
    }
    const manuscript=await w.writing.service.exportHandoff(s,pid,vid);
    if(!manuscript.ready||inputRequests(view).length){
     if(view.chapters.some(c=>c.current_revision_id)){
      const preview=await w.delivery.service.preview(s,pid,vid,'draft','md');
      if(preview.canAssemble)await w.delivery.start(pid,vid,command(data({mode:'draft',formats:['md'],fingerprint:preview.fingerprint})));
     }
     return {kind:'needs_input',choices:['continue','stop']};
    }
    receipt=data({childRunId:view.execution?.runId??null,handoffHash:manuscript.handoffHash,chapterSetHash:manuscript.chapterSetHash});
   }else{
    const preview=await w.delivery.service.preview(s,pid,vid,'candidate','md');
    if(!preview.canAssemble)throw new CloudError('DELIVERY_NOT_READY');
    const fingerprint=renderFingerprint(preview.fingerprint,['md']);
    const view=await w.delivery.read(pid,vid);
    const existing=view.deliveries.find(d=>{
     const delivery=d as typeof d&{status:string;input_fingerprint:string};
     return delivery.status!=='stale'&&delivery.input_fingerprint===fingerprint;
    });
    const child=existing?.execution??await w.delivery.start(pid,vid,command(data({mode:'candidate',formats:['md'],fingerprint:preview.fingerprint})));
    if(child.state!=='succeeded')return wait(String(child.state));
    const saved=(await w.delivery.read(pid,vid)).deliveries.find(d=>(d as unknown as Data).run_id===child.runId);
    if(!saved)throw new CloudError('DELIVERY_NOT_READY');
    if(preview.snapshot.draft||data(saved.audit?.audit??{}).contentVerified!==true)return wait('needs_input');
    receipt=data({childRunId:child.runId,deliveryId:saved.id,manifestHash:(saved as unknown as Data).manifest_hash});
   }
   await progress({hasData:true,textChars:0,reasoningChars:0,toolCalls:1});return {kind:'success',value:data({contract:'jadera-content-1',kind:request.spec.kind,...receipt}),receipt:'content-'+request.attemptId};
  }catch(error){
   if(signal.aborted)throw error;
   const code=errorEnvelope(error,'content').error.code;
   if(code==='INPUT_STALE'){
    // A fact/adoption can change a local snapshot between guarded reads. The
    // parent only coordinates durable children; it never sends a paid call.
    // Re-read the tender binding before deciding whether the plan is stale.
    const current=await stages().tender.read(String(request.spec.input.projectId),String(request.spec.input.versionId));
    if(!current.stale&&digest(current.binding)===request.spec.input.bindingHash){
     return {kind:'deferred',code:'CONTENT_SNAPSHOT_CHANGED',retryAfterMs:1000};
    }
    throw error;
   }
   if(['AUTH_EXPIRED','FORBIDDEN','SCOPE_MISMATCH'].includes(code))return {kind:'authorization_required',code};
   return {kind:'known_failed',code};
  }
 };
 const provider:Provider={execute,querySupported:true,query:(r,s,p)=>execute(r,p??(async()=>{}),s)};
 const worker=createExecutionWorker(persistence,provider,contentRegistry,options.worker,{kinds,refreshScope:getScope,renewAuthorization:renew,validateInput:async(t,i)=>{const c=await tenderContext(t,String(i.projectId),String(i.versionId));if(digest(c.binding)!==i.bindingHash)throw new CloudError('INPUT_STALE');},...(options.boundary?{boundary:options.boundary}:{})},store);
 const api={
  async refresh(pid:string,vid:string,raw:unknown){
   const cmd=tenderCommand(raw);if(Object.keys(cmd.payload).join()!=='fingerprint')throw new CloudError('CONTRACT_INVALID');await options.authorizeCost();
   const s=await getScope(),view=await stages().tender.read(pid,vid),root=await latest(s,pid,vid),bindingHash=digest(view.binding);
   if(!root)throw new CloudError('EXECUTION_NOT_FOUND');
   if(view.project.status==='archived'||view.project.deleted_at||view.version.status==='archived'||await persistence.transaction(s,'project.read',t=>first(t,'prFormalRead',[pid,vid])))throw new CloudError('PROJECT_READ_ONLY');
   if(cmd.payload.fingerprint!==bindingHash)throw new CloudError('INPUT_STALE');
   const steps=kinds.map((kind,i)=>({key:kind,kind,handlerVersion:'1',validatorVersion:'1',dependencies:i?[kinds[i-1]!]:[],input:data({projectId:pid,versionId:vid,bindingHash}),maxAttempts:4}));
   return registry.control(s,parseExecutionCommand({schemaVersion:2,requestId:cmd.requestId,idempotencyKey:cmd.idempotencyKey,expectedRevision:cmd.expectedRevision,operation:'replan',payload:{runId:root.id,plan:{projectId:pid,versionId:vid,target:CONTENT_TARGET,maxUnits:128,steps}}}));
  },
  async start(pid:string,vid:string,raw:unknown){
   const cmd=tenderCommand(raw);if(Object.keys(cmd.payload).join()!=='fingerprint')throw new CloudError('CONTRACT_INVALID');await options.authorizeCost();
   const s=await getScope(),view=await stages().tender.read(pid,vid),bindingHash=digest(view.binding);
   if(view.project.status==='archived'||view.project.deleted_at||view.version.status==='archived'||await persistence.transaction(s,'project.read',t=>first(t,'prFormalRead',[pid,vid])))throw new CloudError('PROJECT_READ_ONLY');
   if(cmd.payload.fingerprint!==bindingHash)throw new CloudError('INPUT_STALE');
   const steps=kinds.map((kind,i)=>({key:kind,kind,handlerVersion:'1',validatorVersion:'1',dependencies:i?[kinds[i-1]!]:[],input:data({projectId:pid,versionId:vid,bindingHash}),maxAttempts:4}));
   return registry.control(s,parseExecutionCommand({schemaVersion:2,requestId:cmd.requestId,idempotencyKey:cmd.idempotencyKey,expectedRevision:cmd.expectedRevision,operation:'start',payload:{projectId:pid,versionId:vid,target:CONTENT_TARGET,maxUnits:128,steps}}));
  },
  async read(pid:string,vid:string,checkBackgroundWork=false){
   const s=await getScope(),w=stages(),t=await w.tender.read(pid,vid),root=await latest(s,pid,vid),execution=root?await registry.read(s,root.id):null;
   const writing=await w.writing.read(pid,vid),delivery=await w.delivery.read(pid,vid),children=root?await persistence.transaction(s,'execution.read',tx=>rows<Run&{target_name:string}>(tx,'exContentChildren',[root.id])):[];
   const background=checkBackgroundWork&&root&&s.allowedActions.includes('execution.control')?await backgroundWork(s,root,children):null;
   const refresh=root?.observed_state==='stale'?await persistence.transaction(s,'execution.read',tx=>inputRefresh(tx,root)):null;
   const grantedBudget=root?await persistence.transaction(s,'execution.read',async tx=>{const goal=(await first<Goal>(tx,'exGoal',[root.goal_id]))!,a=(await first(tx,'exReadGrant',[goal.authorization_id]))!;return contentBudget(a.resources.contentBudget);}):budget;
   const active=children.filter(r=>r.active_slot).at(-1)??(execution?.state==='needs_input'?children.filter(r=>r.observed_state==='failed').at(-1):undefined);
   const child=active?await registry.read(s,String(active.id)):null;
   const requiresExecutionAuthorization=!!root?.active_slot&&root.desired_state==='running'&&
    (root.observed_state==='authorization_required'||children.some(r=>r.active_slot&&r.desired_state==='running'&&r.observed_state==='authorization_required'));
   const tenderOutputCanRetry=child?.state==='failed'&&active?.target_name==='tender-planning'
    ?await w.tender.canIncreaseOutput(String(active.id)):false;
   const md=delivery.deliveries.filter(d=>d.entries.some(e=>e.format==='md')),freshMd=md.some(d=>(d as unknown as Data).status!=='stale');
   const fact=(available:boolean,detail:string,stale=false)=>({state:stale?'stale':available?'available':'pending',detail});
   const stageFacts={analysis:fact(t.requirements.length>0,t.stale?'依据已变化，原解读需核对':t.requirements.length+' 项已提取要求',t.stale),requirements:fact(!!t.baseline,t.baseline?'已有需求基线；实质事项单独确认':'需求确认尚未完成',t.stale),planning:fact(t.nodes.length>0,t.nodes.length+' 个已规划章节',t.stale),writing:fact(writing.chapters.some(c=>c.current_revision_id),writing.chapters.filter(c=>c.current_revision_id).length+' / '+writing.chapters.length+' 章已有正文；核验状态以正文为准',writing.handoff.payload.stale===true),layout:fact(false,'沿用本版成果格式；MD不依赖正式排版服务'),export:fact(freshMd,freshMd?'已有内容稿可浏览下载，正式提交需另行确认':md.length?'旧成果保留为历史，需按当前内容重新核对':'尚无可下载内容稿',md.length>0&&!freshMd)};
   const currentDelivery=delivery.deliveries.find(d=>d.entries.some(e=>e.format==='md')&&(d as unknown as Data).status!=='stale');
   const navigationRuns={tender:t.execution?.runId as string|undefined,writing:writing.execution?.runId as string|undefined,delivery:currentDelivery?.execution.runId as string|undefined,parentState:execution?.state as string|undefined};
   const runIds=[navigationRuns.tender,navigationRuns.writing,navigationRuns.delivery].filter((id):id is string=>!!id);
   const timings=runIds.length?await persistence.transaction(s,'execution.read',tx=>rows<NavigationTiming&Record<string,unknown>>(tx,'exNavigationTiming',[runIds])):[];
   const navigation=navigationFacts(stageFacts,timings,navigationRuns);
   let displayedStage=execution?.state??'idle';
   if(execution?.state==='succeeded')displayedStage='complete';
   if(child)displayedStage=String(active!.target_name);

   return {schemaVersion:1,stageFacts:navigation,fingerprint:digest(t.binding),execution,childExecution:child,inputRefresh:refresh,tenderOutputCanRetry,requiresExecutionAuthorization,backgroundWork:background,stage:displayedStage,evidenceRequests:inputRequests(writing),waiting:writing.fullWaiting,progress:{completed:execution?.completed??0,total:execution?.total??3},deliveries:delivery.deliveries.filter(d=>d.entries.some(e=>e.format==='md')).map(d=>({id:d.id,status:(d as unknown as Data).status,runId:(d as unknown as Data).run_id,entries:d.entries.filter(e=>e.format==='md').map(e=>({name:e.display_name,hash:e.sha256,bytes:e.byte_size}))})),budget:grantedBudget,observedAt:new Date().toISOString()};
  },
  async control(pid:string,vid:string,raw:unknown){
   const s=await getScope(),cmd=parseExecutionCommand(raw),root=await latest(s,pid,vid);if(!root||cmd.payload.runId!==root.id||!['pause','cancel','resume','decide','retrySelected'].includes(cmd.operation))throw new CloudError('FORBIDDEN');
   const result=await registry.control(s,cmd),children=await persistence.transaction(s,'execution.read',t=>rows<Run&{target_name:string}>(t,'exContentChildren',[root.id]));
   for(const child of children){
    const current=await registry.read(s,child.id);
    const recoverable=child.active_slot&&(current.desiredState==='paused'||current.desiredState==='running'&&current.state==='authorization_required');
    const op=['pause','cancel'].includes(cmd.operation)&&child.active_slot?cmd.operation:cmd.operation==='resume'&&recoverable?'resume':null;
    if(!op)continue;
    const stage=createExecutionRepository(persistence,contentRegistry);
    await stage.control(s,{schemaVersion:2,requestId:randomUUID(),idempotencyKey:'parent-'+cmd.idempotencyKey+'-'+child.id,expectedRevision:current.revision,operation:op,payload:{runId:child.id}});
   }
   return result;
  },
  async tick(owner:string,signal?:AbortSignal){
   try{
    const s=await getScope();let worked=false;
    for(const root of await roots(s)){
     if(signal?.aborted)break;
     const progressed=await continueAfterChoices(s,root)||await continueAfterEvidence(s,root)||await queuePartialMarkdown(s,root);
     worked=progressed||worked;
    }
    worked=await worker.tick(s,owner,signal)||worked;
    for(const root of (await roots(s)).filter(r=>r.active_slot&&r.desired_state==='running')){
     const w=stages(root.id);
     for(const stage of [w.tender,w.writing,w.delivery]){
      if(signal?.aborted)break;
      worked=await stage.tick(owner,signal)||worked;
     }
    }
    return worked;
   }
   catch(error){if(error instanceof TransactionRollbackConflict||error instanceof CloudError&&error.code==='REVISION_CONFLICT')return false;throw error;}
  },
  async pending(){const s=await getScope();for(const root of await roots(s)){
   if(!root.active_slot||root.desired_state!=='running')continue;if(activeStates.includes(root.observed_state))return true;
   const children=await persistence.transaction(s,'execution.read',t=>rows<Run>(t,'exContentChildren',[root.id]));
   if(await backgroundWork(s,root,children))return true;
  }return false;},
 };return Object.freeze(api);
}
