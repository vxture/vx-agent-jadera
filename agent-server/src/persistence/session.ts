import {migrationSql,migrationAction} from '../migration/sql.js';
import type { PoolClient, QueryResultRow } from "pg";
import type { TransactionContext } from "../ports.js";
import { CloudError } from "../errors.js";
import { assertScope } from "../scope.js";
import { executionSql, executionAction } from "../execution/sql.js";
import { proposalSql,proposalAction } from "../proposals/sql.js";
import {documentSql,documentAction} from '../documents/sql.js';
import {writingSql,writingAction} from '../writing/sql.js';
import {tenderSql,tenderAction} from '../tender/sql.js';
import {deliverySql,deliveryAction} from '../delivery/sql.js';

// Backend-only SQL registry. No statement or driver is accepted from a request.
const statements = {
  createProject: "INSERT INTO proposal.projects (tenant_id,workspace_id,product_id,org_id,name,status,created_by_kind,created_by_ref,owner_ref) VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8) RETURNING id, project_no::text, name, revision::text",
  readProject: "SELECT id, project_no::text, name, revision::text FROM proposal.projects WHERE tenant_id=$1 AND workspace_id=$2 AND product_id=$3 AND id=$4",
  renameProject: "UPDATE proposal.projects SET name=$5,revision=revision+1 WHERE tenant_id=$1 AND workspace_id=$2 AND product_id=$3 AND id=$4 AND revision=$6::bigint RETURNING id,project_no::text,name,revision::text",
  acceptCommand: "INSERT INTO execution.command_receipts (tenant_id,workspace_id,product_id,project_id,actor_kind,actor_ref,operation,idempotency_key,request_hash,accepted_at,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,statement_timestamp(),'accepted') ON CONFLICT (tenant_id,workspace_id,product_id,actor_kind,actor_ref,operation,idempotency_key) DO NOTHING RETURNING id",
  lockCommand: "SELECT id,project_id,request_hash,status,result_ref FROM execution.command_receipts WHERE tenant_id=$1 AND workspace_id=$2 AND product_id=$3 AND actor_kind=$4 AND actor_ref=$5 AND operation=$6 AND idempotency_key=$7 FOR UPDATE",
  finishCommand: "UPDATE execution.command_receipts SET status='succeeded',result_ref=$5::jsonb,revision=revision+1 WHERE tenant_id=$1 AND workspace_id=$2 AND product_id=$3 AND id=$4 AND status='accepted' RETURNING id",
  prepareUpload: "INSERT INTO document.upload_intents(id,tenant_id,workspace_id,product_id,org_id,purpose,expected_hash,expected_size,expires_at,status,private_object_ref,display_name,mime_type,origin_kind,actor_kind,actor_ref) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'prepared',$10,$11,$12,$13,$14,$15) ON CONFLICT(id) DO NOTHING RETURNING id",
  lockUpload: "SELECT *,expected_size::text AS size FROM document.upload_intents WHERE tenant_id=$1 AND workspace_id=$2 AND product_id=$3 AND id=$4 AND actor_kind=$5 AND actor_ref=$6 FOR UPDATE",
  markUploaded: "UPDATE document.upload_intents SET status='uploaded',revision=revision+1 WHERE id=$1 AND status='prepared'",
  confirmUpload: "UPDATE document.upload_intents SET status='confirmed',revision=revision+1 WHERE id=$1 AND status='uploaded'",
  insertObject: "INSERT INTO document.file_objects(id,tenant_id,workspace_id,product_id,org_id,private_locator,byte_size,sha256,mime_type,origin_kind) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)",
  insertFileVersion: "INSERT INTO document.file_versions(id,tenant_id,workspace_id,product_id,org_id,file_object_id,revision_no,display_name,original_format,origin,actor_kind,actor_ref,upload_intent_id) VALUES($1,$2,$3,$4,$5,$1,1,$6,$7,$8,$9,$10,$1)",
  readConfirmedFile: "SELECT v.id,v.display_name,o.sha256,o.byte_size::text AS size,o.mime_type,o.private_locator FROM document.file_versions v JOIN document.file_objects o ON (o.tenant_id,o.workspace_id,o.product_id,o.id)=(v.tenant_id,v.workspace_id,v.product_id,v.file_object_id) JOIN document.upload_intents u ON (u.tenant_id,u.workspace_id,u.product_id,u.id)=(v.tenant_id,v.workspace_id,v.product_id,v.upload_intent_id) WHERE v.tenant_id=$1 AND v.workspace_id=$2 AND v.product_id=$3 AND v.id=$4 AND u.status='confirmed'",
  cleanupLock: "SELECT *,expected_size::text AS size FROM document.upload_intents WHERE tenant_id=$1 AND workspace_id=$2 AND product_id=$3 AND id=$4 FOR UPDATE",
  cleanupSeal: "UPDATE document.upload_intents SET status='abandoned',revision=revision+1 WHERE id=$1 AND status IN ('prepared','uploaded','expired')",
} as const;
type Session = { client: PoolClient; action: string; active: boolean };
const sessions = new WeakMap<TransactionContext, Session>();

export function issueTransaction(context: TransactionContext, client: PoolClient, action: string): void {
  sessions.set(context, { client, action, active: true });
}
export function revokeTransaction(context: TransactionContext): void {
  const session = sessions.get(context);
  if (session) session.active = false;
}
// Project changes can invalidate existing execution rows and emit the existing
// safe projection, never start/control/lease/dispatch an external operation.
const proposalInvalidationKeys=new Set(["exReadRunUnlocked","exSteps","exUpdateStep","exDispatch","exUpdateRun","exAllEvents","exAttempts","exLeases","exGoal","exReadGrant","exCalls","exHumans","exInsert_event","exInsert_outbox","exProjection"]);
export async function queryStatement<T extends QueryResultRow>(context: TransactionContext, key: keyof typeof statements | string, values: readonly unknown[]) {
  const session = sessions.get(context);
  if (!session?.active) throw new CloudError("TRANSACTION_INVALID");
  const exAction=executionAction(key);
  const prAction=proposalAction(key);
  const docAction=documentAction(key);
  const tdAction=tenderAction(key);
  const wrAction=writingAction(key);
  const dlAction=deliveryAction(key);
  const mgAction=migrationAction(key);
  if (!Object.hasOwn(statements, key) && !exAction && !prAction && !docAction&&!tdAction&&!wrAction&&!dlAction&&!mgAction) throw new CloudError("CONTRACT_INVALID");
  const action = mgAction??dlAction??wrAction??tdAction??docAction ?? prAction ?? exAction ?? (key === "readProject" ? "project.read" : key === "readConfirmedFile" ? "file.read"
    : key === "cleanupLock" || key === "cleanupSeal" ? "file.cleanup"
    : ["prepareUpload", "lockUpload", "markUploaded", "confirmUpload", "insertObject", "insertFileVersion"].includes(key) ? "file.write" : "project.write");
  assertScope(context.scope, exAction ? session.action : action);
  // Execution commands/work use a single short transaction but may read their own
  // rows. Control may mutate only execution SQL, never project/file statements.
  if (session.action !== action && !(mgAction==='project.read'&&key==='mgFile'&&['document.view','document.edit'].includes(session.action)) && !(dlAction&&(session.action==='execution.work'||session.action==='execution.control'&&key==='dlInsert_delivery'||dlAction==='project.read'&&['project.write','execution.control'].includes(session.action))) && !(wrAction&&(session.action==='execution.work'||session.action==='execution.control'&&['wrAttach','wrLock','wrRead'].includes(key)||wrAction==='project.read'&&['project.write','execution.control'].includes(session.action))) && !(tdAction&&(session.action==='execution.work'||session.action==='execution.control'&&['tdWorkflowSet','tdLock'].includes(key)||tdAction==='project.read'&&['project.write','execution.control','execution.work'].includes(session.action))) && !(docAction==='document.view'&&session.action==='document.edit') && !(key==='docDraftTransfer'&&session.action==='project.write') && !(prAction==="project.read"&&["project.write","execution.work","execution.control","document.view","document.edit"].includes(session.action)) && !(exAction && session.action==="project.write"&&proposalInvalidationKeys.has(key)) && !(exAction && ["execution.control","execution.work"].includes(session.action)
    && (action==="execution.read" || session.action==="execution.control"&&action==="execution.work")))
    throw new CloudError("FORBIDDEN");
  return session.client.query<T>(mgAction?migrationSql[key]!:dlAction?deliverySql[key]!:wrAction?writingSql[key]!:tdAction?tenderSql[key]!:docAction?documentSql[key]!:prAction?proposalSql[key]!:exAction ? executionSql[key]! : statements[key as keyof typeof statements], [...values]);
}
