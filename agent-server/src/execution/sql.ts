import { providerSql } from "./call-sql.js";
// Fixed server-side SQL registry. No identifiers or statements come from a caller.
const definitions = {
  goal: ["goals","compilation_version_id,target,automation_policy_revision,authorization_id,status"],
  authorization: ["authorizations","subject_kind,subject_ref,requested_by_kind,requested_by_ref,goal_id,actions,resources,policy_revision,expires_at"],
  run: ["runs","goal_id,content_parent_run_id,parent_run_id,current_plan_revision_id,desired_state,observed_state,concurrency_key,active_slot,control_reason,control_actor_ref"],
  manifest: ["input_manifests","schema_version,fingerprint,configuration"],
  plan: ["plan_revisions","run_id,revision_no,input_manifest_id,plan_hash"],
  step: ["steps","run_id,plan_revision_id,kind,input_fingerprint,status,artifact_contract,next_run_at,handler_version,validator_version,current_attempt_id"],
  dependency: ["step_dependencies","run_id,plan_revision_id,step_id,depends_on_step_id"],
  attempt: ["attempts","run_id,step_id,input_fingerprint,dispatch_state,provider_request_ref,result_artifact_id,outcome,execution_fence,resumed_from_attempt_id"],
  artifact: ["artifacts","run_id,step_id,kind,file_version_id,inline_result,sha256,schema_version,origin_attempt_id,reused_from_artifact_id"],
  checkpoint: ["checkpoints","run_id,step_id,artifact_id,input_fingerprint,verified_revision,applied_revision,fence"],
  event: ["execution_events","run_id,sequence,job_revision,kind,payload_schema,safe_payload,observed_at"],
  outbox: ["outbox_entries","run_id,event_id,target_channel,status"],
  projection: ["projections","run_id,projection_kind,source_sequence,projection_schema,safe_snapshot"],
  dispatch: ["dispatch_entries","run_id,step_id,next_run_at,pool_kind,claim_state"],
  budget: ["budget_reservations","authorization_id,attempt_id,reserved_units,status"],
  human: ["human_requests","run_id,step_id,allowed_choices,root_cause,input_fingerprint,affected_set_manifest_id,status"],
  decision: ["decision_events","run_id,human_request_id,actor_kind,actor_ref,policy_revision,authorization_id,choice,basis_fingerprint,command_receipt_id"],
} as const;
const inserts = Object.fromEntries(Object.entries(definitions).map(([key,[table,fields]])=>{
  const cols="id,tenant_id,workspace_id,product_id,org_id,project_id,"+fields;
  return ["exInsert_"+key,"INSERT INTO execution."+table+"("+cols+") SELECT "+cols+" FROM jsonb_populate_record(NULL::execution."+table+",$1::jsonb) RETURNING *"];
}));
export const executionSql: Readonly<Record<string,string>> = Object.freeze({
  ...providerSql,
  ...inserts,
  // IDs/isolation keys are immutable. Serialize controls without blocking the
  // deferred KEY SHARE checks of facts/checkpoints being committed by a worker.
  exVersion:"SELECT id FROM proposal.compilation_versions WHERE project_id=$1 AND id=$2 FOR NO KEY UPDATE",
  exLockProject:"SELECT id FROM proposal.projects WHERE id=$1 FOR NO KEY UPDATE",
  exReadRun:"SELECT *,revision::text AS rev FROM execution.runs WHERE id=$1 FOR SHARE",
  exReadRunUnlocked:"SELECT *,revision::text AS rev FROM execution.runs WHERE id=$1",
  exLockRun:"SELECT *,revision::text AS rev FROM execution.runs WHERE id=$1 FOR UPDATE",
  exActive:"SELECT *,revision::text AS rev FROM execution.runs WHERE project_id=$1 AND concurrency_key=$2 AND active_slot LIMIT 1",
  exGoal:"SELECT * FROM execution.goals WHERE id=$1",
  exContentRoots:"SELECT r.*,r.revision::text AS rev,g.compilation_version_id FROM execution.runs r JOIN execution.goals g ON g.id=r.goal_id JOIN execution.authorizations a ON a.id=g.authorization_id WHERE r.active_slot AND g.target->>'name'='content-to-markdown' AND a.subject_kind=$1 AND a.subject_ref=$2 ORDER BY r.updated_at,r.id LIMIT 100",
  exContentLatest:"SELECT r.*,r.revision::text AS rev,g.compilation_version_id FROM execution.runs r JOIN execution.goals g ON g.id=r.goal_id JOIN execution.authorizations a ON a.id=g.authorization_id WHERE r.project_id=$1 AND g.compilation_version_id=$2 AND a.subject_kind=$3 AND a.subject_ref=$4 AND g.target->>'name'='content-to-markdown' ORDER BY r.created_at DESC,r.id DESC LIMIT 1",
  exContentChildren:"SELECT r.*,r.revision::text AS rev,g.compilation_version_id,g.target->>'name' AS target_name FROM execution.runs r JOIN execution.goals g ON g.id=r.goal_id WHERE r.content_parent_run_id=$1 ORDER BY r.created_at,r.id LIMIT 100",
  exReadGrant:"SELECT *,expires_at>clock_timestamp() AND revoked_at IS NULL AS live FROM execution.authorizations WHERE id=$1",
  exSetAuthorization:"UPDATE execution.goals SET authorization_id=$2,revision=revision+1 WHERE id=$1",
  exPlan:"SELECT p.*,m.configuration FROM execution.plan_revisions p JOIN execution.input_manifests m ON m.id=p.input_manifest_id WHERE p.id=$1",
  exSteps:"SELECT *,revision::text AS rev FROM execution.steps WHERE run_id=$1 ORDER BY step_no",
  exNavigationTiming:`SELECT s.run_id,s.id,s.artifact_contract->>'kind' AS kind,s.status,
    (SELECT min(a.created_at) FROM execution.attempts a WHERE a.step_id=s.id) AS started_at,
    CASE WHEN s.status='succeeded' THEN (SELECT min(e.observed_at) FROM execution.execution_events e
      WHERE e.run_id=s.run_id AND e.safe_payload @> jsonb_build_object('planRevisionId',r.current_plan_revision_id::text,
        'steps',jsonb_build_array(jsonb_build_object('stepId',s.id::text,'state','succeeded')))) END AS completed_at
    FROM execution.steps s JOIN execution.runs r ON r.id=s.run_id
    WHERE s.run_id=ANY($1::uuid[]) AND s.plan_revision_id=r.current_plan_revision_id ORDER BY s.run_id,s.step_no`,
  exAttempts:"SELECT *,revision::text AS rev FROM execution.attempts WHERE run_id=$1 ORDER BY attempt_no",
  exArtifacts:"SELECT * FROM execution.artifacts WHERE run_id=$1",
  exCheckpoints:"SELECT * FROM execution.checkpoints WHERE run_id=$1",
  exLeases:"SELECT *,lease_until>clock_timestamp() AS live FROM execution.leases WHERE run_id=$1",
  exHumans:"SELECT * FROM execution.human_requests WHERE run_id=$1",
  exDecisions:"SELECT d.*,h.step_id FROM execution.decision_events d JOIN execution.human_requests h ON h.id=d.human_request_id WHERE d.run_id=$1 ORDER BY d.created_at DESC",
  exEvents:"SELECT * FROM execution.execution_events WHERE run_id=$1 AND sequence>$2::bigint ORDER BY sequence LIMIT 100",
  exEvent:"SELECT * FROM execution.execution_events WHERE id=$1",
  exAllEvents:"SELECT * FROM execution.execution_events WHERE run_id=$1 ORDER BY sequence DESC LIMIT 1",
  exReceiptInsert:"INSERT INTO execution.command_receipts(tenant_id,workspace_id,product_id,project_id,actor_kind,actor_ref,operation,idempotency_key,request_hash,accepted_at,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp(),'accepted') ON CONFLICT(tenant_id,workspace_id,product_id,actor_kind,actor_ref,operation,idempotency_key) DO NOTHING RETURNING id",
  exReceipt:"SELECT * FROM execution.command_receipts WHERE actor_kind=$1 AND actor_ref=$2 AND operation=$3 AND idempotency_key=$4 FOR UPDATE",
  exReceiptFinish:"UPDATE execution.command_receipts SET status='succeeded',result_ref=$2::jsonb,revision=revision+1 WHERE id=$1 AND status='accepted'",
  exUpdateRun:"UPDATE execution.runs SET current_plan_revision_id=$2,desired_state=$3,observed_state=$4,active_slot=$5,control_reason=$6,control_actor_ref=$7,revision=revision+1 WHERE id=$1 RETURNING *,revision::text AS rev",
  exUpdateStep:"UPDATE execution.steps SET status=$2,next_run_at=$3,current_attempt_id=$4,revision=revision+1 WHERE id=$1",
  exAttemptPhase:"UPDATE execution.attempts SET dispatch_state=$2::varchar,outcome=$3::varchar,result_artifact_id=$4,error_code=$5,error_kind=$6,ended_at=CASE WHEN $3::varchar IN ('succeeded','failed') THEN clock_timestamp() ELSE ended_at END,last_commit_at=CASE WHEN $2::varchar='applied' THEN clock_timestamp() ELSE last_commit_at END,revision=revision+1 WHERE id=$1 RETURNING revision::text AS rev",
  exProgress:"UPDATE execution.attempts SET text_chars=$2::bigint,reasoning_chars=$3::bigint,provider_request_ref=coalesce(provider_request_ref,$4),last_model_data_at=CASE WHEN $5 THEN clock_timestamp() ELSE last_model_data_at END,dispatch_state=CASE WHEN $5 THEN 'receiving' ELSE dispatch_state END,tool_calls=$6::bigint,revision=revision+1 WHERE id=$1 AND outcome='pending'",
  exClaimRun:"SELECT r.*,r.revision::text AS rev FROM execution.runs r WHERE r.active_slot AND EXISTS(SELECT FROM execution.dispatch_entries d JOIN execution.steps s ON s.id=d.step_id LEFT JOIN execution.leases l ON l.step_id=s.id WHERE d.run_id=r.id AND d.claim_state IN ('ready','claimed') AND s.plan_revision_id=r.current_plan_revision_id AND s.status IN ('queued','running','verifying','waiting_retry','reconciling') AND d.next_run_at<=clock_timestamp() AND (l.id IS NULL OR l.lease_until<=clock_timestamp()) AND NOT EXISTS(SELECT FROM execution.step_dependencies dep JOIN execution.steps upstream ON upstream.id=dep.depends_on_step_id WHERE dep.step_id=s.id AND upstream.status<>'succeeded')) ORDER BY r.updated_at,r.id FOR UPDATE OF r SKIP LOCKED LIMIT 1",
  exLease:"INSERT INTO execution.leases(tenant_id,workspace_id,product_id,project_id,run_id,step_id,owner_ref,fence,lease_until,heartbeat_at) VALUES($1,$2,$3,$4,$5,$6,$7,1,clock_timestamp()+$8::double precision*interval '1 millisecond',clock_timestamp()) ON CONFLICT(tenant_id,workspace_id,product_id,step_id) DO UPDATE SET owner_ref=EXCLUDED.owner_ref,fence=execution.leases.fence+1,lease_until=EXCLUDED.lease_until,heartbeat_at=EXCLUDED.heartbeat_at,revision=execution.leases.revision+1 WHERE execution.leases.lease_until<=clock_timestamp() RETURNING *,fence::text AS token",
  exRenew:"UPDATE execution.leases SET heartbeat_at=clock_timestamp(),lease_until=clock_timestamp()+$4::double precision*interval '1 millisecond',revision=revision+1 WHERE step_id=$1 AND owner_ref=$2 AND fence=$3::bigint AND lease_until>clock_timestamp() RETURNING fence",
  exRelease:"UPDATE execution.leases SET lease_until=clock_timestamp(),revision=revision+1 WHERE step_id=$1 AND owner_ref=$2 AND fence=$3::bigint",
  exDispatch:"UPDATE execution.dispatch_entries SET claim_state=$2,next_run_at=coalesce($3,clock_timestamp()),revision=revision+1 WHERE step_id=$1",
  exScopeLock:"SELECT pg_try_advisory_xact_lock(hashtextextended(current_setting('jadera.tenant_id')||current_setting('jadera.workspace_id')||current_setting('jadera.product_id'),0)) AS acquired",
  exLiveLeases:"SELECT count(*)::int AS count FROM execution.leases WHERE lease_until>clock_timestamp()",
  exBudget:"SELECT coalesce(sum(b.reserved_units),0)::text AS units FROM execution.budget_reservations b JOIN execution.authorizations a ON a.id=b.authorization_id WHERE a.goal_id=$1 AND b.status IN ('reserved','settled','unknown')",
  exSetBudget:"UPDATE execution.budget_reservations SET status=$2,settled_receipt_ref=$3,revision=revision+1 WHERE attempt_id=$1 AND status IN ('reserved','unknown')",
  exHumanAnswer:"UPDATE execution.human_requests SET status=$2,revision=revision+1 WHERE id=$1 AND status='open'",
  exProjection:"INSERT INTO execution.projections(tenant_id,workspace_id,product_id,project_id,run_id,projection_kind,source_sequence,projection_schema,safe_snapshot) VALUES($1,$2,$3,$4,$5,'execution', $6::bigint,2,$7::jsonb) ON CONFLICT(tenant_id,workspace_id,product_id,run_id,projection_kind) DO UPDATE SET source_sequence=EXCLUDED.source_sequence,projection_schema=2,safe_snapshot=EXCLUDED.safe_snapshot,revision=execution.projections.revision+1 WHERE execution.projections.source_sequence<EXCLUDED.source_sequence",
  exClaimRunOfKinds:"SELECT r.*,r.revision::text AS rev FROM execution.runs r WHERE r.active_slot AND ($4::uuid IS NULL OR r.content_parent_run_id=$4::uuid) AND EXISTS(SELECT FROM execution.goals g JOIN execution.authorizations a ON a.id=g.authorization_id WHERE g.id=r.goal_id AND a.subject_kind=$2 AND a.subject_ref=$3) AND NOT EXISTS(SELECT FROM execution.steps s WHERE s.run_id=r.id AND s.plan_revision_id=r.current_plan_revision_id AND NOT(s.kind=ANY($1::text[]))) AND EXISTS(SELECT FROM execution.dispatch_entries d JOIN execution.steps s ON s.id=d.step_id LEFT JOIN execution.leases l ON l.step_id=s.id WHERE d.run_id=r.id AND d.claim_state IN ('ready','claimed') AND s.plan_revision_id=r.current_plan_revision_id AND s.status IN ('queued','running','verifying','waiting_retry','reconciling') AND d.next_run_at<=clock_timestamp() AND (l.id IS NULL OR l.lease_until<=clock_timestamp()) AND NOT EXISTS(SELECT FROM execution.step_dependencies dep JOIN execution.steps upstream ON upstream.id=dep.depends_on_step_id WHERE dep.step_id=s.id AND upstream.status<>'succeeded')) ORDER BY r.updated_at,r.id FOR UPDATE OF r SKIP LOCKED LIMIT 1",
  exReadProjection:"SELECT safe_snapshot FROM execution.projections WHERE run_id=$1 AND projection_kind='execution'",
  exCallProviderCount:"SELECT count(*)::text AS count FROM execution.provider_calls c JOIN execution.runs r ON r.id=c.run_id WHERE r.goal_id=$1 AND c.provider=$2 AND c.status<>'not_sent'",
  exOutboxClaim:"UPDATE execution.outbox_entries SET status='sending',claim_owner=$1,claim_until=clock_timestamp()+$2::double precision*interval '1 millisecond',attempt_count=attempt_count+1,revision=revision+1 WHERE id=(SELECT id FROM execution.outbox_entries WHERE status='pending' OR (status='sending' AND claim_until<=clock_timestamp()) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *",
  exOutboxAck:"UPDATE execution.outbox_entries SET status='sent',published_at=clock_timestamp(),revision=revision+1 WHERE id=$1 AND claim_owner=$2 AND revision=$3::bigint AND claim_until>clock_timestamp() AND status='sending' RETURNING id",
});
export function executionAction(key:string): string|undefined {
  if(!Object.hasOwn(executionSql,key))return undefined;
  if(['exCalls','exContentRoots','exContentLatest','exContentChildren','exContentCallBudget','exContentProviderCount','exNavigationTiming'].includes(key))return "execution.read";
  return ["exReadRun","exReadRunUnlocked","exPlan","exSteps","exAttempts","exArtifacts","exCheckpoints","exLeases","exHumans","exDecisions","exEvents","exEvent","exAllEvents","exReadProjection","exGoal","exReadGrant"].includes(key) ? "execution.read"
    : key.startsWith("exReceipt")||["exVersion","exLockProject","exActive"].includes(key) ? "execution.control" : "execution.work";
}
