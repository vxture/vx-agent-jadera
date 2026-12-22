import { createHash } from "node:crypto";
import type { PersistencePort, TransactionContext } from "../ports.js";
import { CloudError } from "../errors.js";
import { isIdentifier } from "../contracts.js";
import { assertScope, type Scope } from "../scope.js";
import { isDatabaseUuid } from "./postgres.js";
import { queryStatement } from "./session.js";

export interface ProjectRow { readonly id: string; readonly project_no: string; readonly name: string; readonly revision: string }
const scopeArgs = (scope: Scope) => [scope.tenantId, scope.workspaceId, scope.productId];
function nameValid(name: unknown): name is string { return typeof name === "string" && name.trim().length > 0 && name.length <= 1000; }

export async function readProject(context: TransactionContext, id: string): Promise<ProjectRow | undefined> {
  assertScope(context.scope, "project.read");
  if (!isDatabaseUuid(id)) throw new CloudError("CONTRACT_INVALID");
  return (await queryStatement<ProjectRow>(context, "readProject", [...scopeArgs(context.scope), id])).rows[0];
}
export async function createProject(context: TransactionContext, name: string): Promise<ProjectRow> {
  assertScope(context.scope, "project.write");
  if (!nameValid(name)) throw new CloudError("CONTRACT_INVALID");
  const s=context.scope,owner=s.actor.kind==='user'?s.actor.id:s.requestedBy?.kind==='user'?s.requestedBy.id:null;
  const row = (await queryStatement<ProjectRow>(context, "createProject", [...scopeArgs(s), s.orgId ?? null, name,s.actor.kind,s.actor.id,owner])).rows[0];
  if (!row) throw new CloudError("PERSISTENCE_FAILED");
  return Object.freeze(row);
}
/** One bounded command primitive; no business scheduling or external effect. */
export function createProjectRepository(persistence: PersistencePort) {
  return Object.freeze({
    read(scope: Scope, id: string) { return persistence.transaction(scope, "project.read", tx => readProject(tx, id)); },
    create(scope: Scope, name: string) { return persistence.transaction(scope, "project.write", tx => createProject(tx, name)); },
    rename(scope: Scope, input: Readonly<{ id: string; name: string; expectedRevision: string; idempotencyKey: string }>) {
      assertScope(scope, "project.write");
      if (!input || !isDatabaseUuid(input.id) || !nameValid(input.name) || !isIdentifier(input.idempotencyKey)
        || typeof input.expectedRevision !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(input.expectedRevision) || BigInt(input.expectedRevision) > 9_223_372_036_854_775_807n)
        throw new CloudError("CONTRACT_INVALID");
      // Detach before any await; callers cannot mutate a pending command.
      const request = Object.freeze({ ...input });
      const hash = createHash("sha256").update(JSON.stringify([request.id, request.name, request.expectedRevision])).digest("hex");
      return persistence.transaction(scope, "project.write", async tx => {
        const s = scopeArgs(scope), actor = [scope.actor.kind, scope.actor.id, "project.rename", request.idempotencyKey];
        const accepted = await queryStatement<{id:string}>(tx, "acceptCommand", [...s, request.id, ...actor, hash]);
        const receipt = (await queryStatement<{id:string;project_id:string;request_hash:string;status:string;result_ref:ProjectRow}>(tx, "lockCommand", [...s, ...actor])).rows[0];
        if (!receipt || receipt.request_hash !== hash || receipt.project_id !== request.id) throw new CloudError("REVISION_CONFLICT");
        if (accepted.rowCount === 0) {
          if (receipt.status !== "succeeded") throw new CloudError("REVISION_CONFLICT");
          return Object.freeze(receipt.result_ref);
        }
        const row = (await queryStatement<ProjectRow>(tx, "renameProject", [...s, request.id, request.name, request.expectedRevision])).rows[0];
        if (!row) throw new CloudError("REVISION_CONFLICT");
        await queryStatement(tx, "finishCommand", [...s, receipt.id, JSON.stringify(row)]);
        return Object.freeze(row);
      });
    },
  });
}
