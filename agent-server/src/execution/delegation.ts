import type { Scope,IdentityPort } from "../scope.js";
import { authorizeScope,assertScope } from "../scope.js";
import type { PersistencePort } from "../ports.js";
import { CloudError } from "../errors.js";
import { authorization,insert,locked,record,rows } from "./repository.js";
import { data,digest,type Data } from "./contracts.js";

export interface GoalDelegation {readonly serviceActor:string;readonly credentialRef:string;readonly expiresAtMs:number;readonly callBudget:{readonly calls:number;readonly input:number;readonly output:number}}
export async function bindGoalBudget(persistence:PersistencePort,scope:Scope,runId:string,budget:GoalDelegation["callBudget"]):Promise<void>{
  assertScope(scope,"execution.control");
  if(![budget.calls,budget.input,budget.output].every(n=>Number.isSafeInteger(n)&&n>=0)||budget.calls<1||budget.calls>32)throw new CloudError("CONTRACT_INVALID");
  await persistence.transaction(scope,"execution.control",async tx=>{
    const run=await locked(tx,runId),prior=await authorization(tx,run,true);
    if(prior.resources.callBudget!==undefined){if(digest(prior.resources.callBudget)!==digest(budget)){throw new CloudError("REVISION_CONFLICT");}return;}
    const next=await insert<{id:string}>(tx,"authorization",run.project_id,{goal_id:run.goal_id,subject_kind:scope.actor.kind,subject_ref:scope.actor.id,requested_by_kind:scope.requestedBy?.kind??null,requested_by_ref:scope.requestedBy?.id??null,actions:prior.actions,resources:{...prior.resources,callBudget:budget},policy_revision:scope.authzRevision,expires_at:new Date(prior.expires_at).toISOString()});
    await rows(tx,"exSetAuthorization",[run.goal_id,next.id]);await record(tx,run,"call_budget_bound");
  });
}
/** User preauthorization is explicit and produces a new immutable authorization lineage. */
export async function delegateGoal(persistence:PersistencePort,scope:Scope,runId:string,grant:GoalDelegation,registered:(service:string,reference:string)=>Promise<boolean>):Promise<void>{
  assertScope(scope,"execution.delegate");
  if(scope.mode!=="obo"||scope.actor.kind!=="user"||!Number.isSafeInteger(grant.expiresAtMs)||grant.expiresAtMs<=Date.now()||grant.expiresAtMs>Date.now()+86400000
    ||!await registered(grant.serviceActor,grant.credentialRef)||![grant.callBudget.calls,grant.callBudget.input,grant.callBudget.output].every(n=>Number.isSafeInteger(n)&&n>=0))throw new CloudError("FORBIDDEN");
  await persistence.transaction(scope,"execution.control",async tx=>{
    const run=await locked(tx,runId),prior=await authorization(tx,run,true);
    if(prior.resources.callBudget!==undefined&&digest(prior.resources.callBudget)!==digest(grant.callBudget))throw new CloudError("REVISION_CONFLICT");
    const next=await insert<{id:string}>(tx,"authorization",run.project_id,{goal_id:run.goal_id,subject_kind:scope.actor.kind,subject_ref:scope.actor.id,
      requested_by_kind:null,requested_by_ref:null,actions:prior.actions,resources:{...prior.resources,delegation:{offline:true,serviceActor:grant.serviceActor,credentialRef:grant.credentialRef},callBudget:grant.callBudget},policy_revision:scope.authzRevision,expires_at:new Date(grant.expiresAtMs).toISOString()});
    await rows(tx,"exSetAuthorization",[run.goal_id,next.id]);await record(tx,run,"goal_delegated");
  });
}
/** Reference-only credential renewal is supplied by a protected vault; no token is persisted. */
export function createDelegatedScopes(identity:IdentityPort,readGrant:()=>Promise<{scope:Scope;grant:{resources:Data;live:boolean}}>,renew:(reference:string)=>Promise<string>){
  return async():Promise<Scope>=>{
    const {scope,grant}=await readGrant(),delegation=data(grant.resources.delegation);
    if(!grant.live||delegation.offline!==true||typeof delegation.credentialRef!=="string")throw new CloudError("FORBIDDEN");
    const next=await authorizeScope(identity,{value:await renew(delegation.credentialRef)},{workspaceId:scope.workspaceId,productId:scope.productId,action:"execution.work"});
    if(next.mode!=="service"||next.actor.id!==delegation.serviceActor||next.requestedBy?.id!==scope.actor.id||next.tenantId!==scope.tenantId)throw new CloudError("FORBIDDEN");
    return next;
  };
}
