import type {TransactionContext} from '../ports.js';
import {queryStatement} from '../persistence/session.js';
import {CloudError} from '../errors.js';
import type {Run,Authorization,Goal} from './repository.js';
import {data} from './contracts.js';
import {randomUUID} from 'node:crypto';

export const CONTENT_TARGET='content-to-markdown';
async function one<T extends import('pg').QueryResultRow>(tx:TransactionContext,key:string,args:unknown[]){return (await queryStatement<T>(tx,key,args)).rows[0];}
/** A separate immutable column preserves the original same-goal restart lineage. */
export async function contentParent(tx:TransactionContext,run:Run,lock=false){
 if(!run.content_parent_run_id)return null;
 const parent=await one<Run>(tx,lock?'exLockRun':'exReadRunUnlocked',[run.content_parent_run_id]);
 if(!parent)throw new CloudError('SCOPE_MISMATCH');
 const goal=await one<Goal>(tx,'exGoal',[parent.goal_id]);
 if(goal?.target.name!==CONTENT_TARGET)throw new CloudError('SCOPE_MISMATCH');
 const child=await one<Goal>(tx,'exGoal',[run.goal_id]);
 let grant=await one<Authorization>(tx,'exReadGrant',[goal.authorization_id]);
 if(parent.project_id!==run.project_id||child?.compilation_version_id!==goal.compilation_version_id||parent.content_parent_run_id)throw new CloudError('SCOPE_MISMATCH');
 if(!grant||grant.revoked_at||Number(grant.policy_revision)>tx.scope.authzRevision)throw new CloudError('AUTH_EXPIRED');
 if(grant.subject_kind!==tx.scope.actor.kind||grant.subject_ref!==tx.scope.actor.id)throw new CloudError('FORBIDDEN');
 if(parent.desired_state==='running'&&!parent.active_slot)throw new CloudError('EXECUTION_STATE_INVALID');
 if(new Date(String(grant.expires_at)).getTime()<Math.min(tx.scope.expiresAtMs,Date.now()+10000)){
  const next=await one<Authorization>(tx,'exInsert_authorization',[JSON.stringify({id:randomUUID(),tenant_id:tx.scope.tenantId,workspace_id:tx.scope.workspaceId,product_id:tx.scope.productId,org_id:tx.scope.orgId??null,project_id:parent.project_id,goal_id:goal.id,subject_kind:grant.subject_kind,subject_ref:grant.subject_ref,requested_by_kind:grant.requested_by_kind,requested_by_ref:grant.requested_by_ref,actions:grant.actions,resources:grant.resources,policy_revision:tx.scope.authzRevision,expires_at:new Date(tx.scope.expiresAtMs).toISOString()})]);
  if(!next)throw new CloudError('PERSISTENCE_FAILED');await queryStatement(tx,'exSetAuthorization',[goal.id,next.id]);grant={...next,live:true};
 }
 return {run:parent,grant,budget:data(grant.resources.contentBudget)};
}
export async function validateContentParent(tx:TransactionContext,parentId:string,projectId:string,versionId:string){
 const run=await one<Run>(tx,'exReadRunUnlocked',[parentId]);
 const goal=run&&await one<Goal>(tx,'exGoal',[run.goal_id]);
 const grant=goal&&await one<Authorization>(tx,'exReadGrant',[goal.authorization_id]);
 if(!run||run.project_id!==projectId||goal?.compilation_version_id!==versionId||goal.target.name!==CONTENT_TARGET||run.content_parent_run_id)throw new CloudError('SCOPE_MISMATCH');
 if(!grant?.live)throw new CloudError('AUTH_EXPIRED');
 if(grant.subject_kind!==tx.scope.actor.kind||grant.subject_ref!==tx.scope.actor.id)throw new CloudError('FORBIDDEN');
 if(run.desired_state!=='running'||!run.active_slot)throw new CloudError('EXECUTION_STATE_INVALID');
 return run;
}
