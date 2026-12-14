import { CloudError } from "../errors.js";
import { assertScope, type Scope } from "../scope.js";
import type { PersistencePort, TransactionContext } from "../ports.js";
import { isDatabaseUuid } from "../persistence/postgres.js";
import { queryStatement } from "../persistence/session.js";
import type { PrivateObjectStore } from "../objects/oss.js";
import { collectBytes, bytesContent, MAX_FILE_BYTES } from "../objects/integrity.js";

type Intent = {
  id: string; expected_hash: string; size: string; expires_at: Date; status: string;
  private_object_ref: string; display_name: string; mime_type: string; origin_kind: string;
  actor_kind: string; actor_ref: string; purpose: string;
};
export interface UploadInput {
  readonly id: string; readonly name: string; readonly mime: string; readonly sha256: string;
  readonly size: number; readonly purpose: "main" | "attachment" | "clarification" | "asset" | "generated";
  readonly origin: "external" | "internal" | "generated";
}
const args = (s: Scope) => [s.tenantId, s.workspaceId, s.productId];
const actor = (s: Scope) => [s.actor.kind, s.actor.id];
function validId(id: string): void { if (!isDatabaseUuid(id)) {throw new CloudError("CONTRACT_INVALID");} }
function inputValid(i: UploadInput): void {
  if (!i || !isDatabaseUuid(i.id) || typeof i.name !== "string" || !i.name.trim() || i.name.length > 255 || /[\x00-\x1f\x7f/\\]/.test(i.name)
    || !/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/i.test(i.mime) || i.mime.length > 200
    || !/^[0-9a-f]{64}$/.test(i.sha256) || !Number.isSafeInteger(i.size) || i.size < 0 || i.size > MAX_FILE_BYTES
    || !["main", "attachment", "clarification", "asset", "generated"].includes(i.purpose)
    || !["external", "internal", "generated"].includes(i.origin)) throw new CloudError("CONTRACT_INVALID");
}
async function lock(tx: TransactionContext, id: string): Promise<Intent> {
  const r = (await queryStatement<Intent>(tx, "lockUpload", [...args(tx.scope), id, ...actor(tx.scope)])).rows[0];
  if (!r) throw new CloudError("FILE_NOT_FOUND");
  return r;
}
function live(i: Intent): void {
  if (!["prepared", "uploaded"].includes(i.status) || i.expires_at.getTime() <= Date.now()) throw new CloudError("FILE_STATE_INVALID");
}
export function createFileService(persistence: PersistencePort, objects: PrivateObjectStore) {
  const checkKey = (s: Scope, i: Intent) => { if (i.private_object_ref !== objects.key(s, i.id)) {throw new CloudError("FILE_STATE_INVALID");} };
  const inspect = (s: Scope, id: string) => persistence.transaction(s, "file.write", tx => lock(tx, id));
  const verify = async (s: Scope, i: Intent) => {
    checkKey(s, i);
    return collectBytes(await objects.read(s, i.id), Number(i.size), i.expected_hash);
  };
  return Object.freeze({
    async prepare(scope: Scope, input: UploadInput) {
      assertScope(scope, "file.write"); inputValid(input);
      const request = Object.freeze({ ...input }), key = objects.key(scope, request.id);
      const expiresAt = new Date(Date.now() + 15 * 60_000);
      return persistence.transaction(scope, "file.write", async tx => {
        await queryStatement(tx, "prepareUpload", [request.id, ...args(scope), scope.orgId ?? null, request.purpose, request.sha256, request.size, expiresAt,
          key, request.name, request.mime, request.origin, ...actor(scope)]);
        const row = await lock(tx, request.id);
        if (row.expected_hash !== request.sha256 || row.size !== String(request.size) || row.display_name !== request.name || row.mime_type !== request.mime
          || row.origin_kind !== request.origin || row.purpose !== request.purpose || row.private_object_ref !== key) throw new CloudError("REVISION_CONFLICT");
        if (row.status !== "confirmed") live(row);
        return Object.freeze({ id: row.id, status: row.status, expiresAt: row.expires_at.toISOString() });
      });
    },
    async upload(scope: Scope, id: string, content: AsyncIterable<Uint8Array>) {
      assertScope(scope, "file.write"); assertScope(scope, "file.read"); validId(id);
      const row = await inspect(scope, id); live(row); checkKey(scope, row);
      const bytes = await collectBytes(content, Number(row.size), row.expected_hash);
      // Reusing a PUT after an ambiguous response cannot overwrite a stored object.
      try { await objects.put(scope, id, bytes, row.mime_type); }
      catch (error) { if (!(error instanceof CloudError) || !["FILE_STATE_INVALID", "OBJECT_FAILED"].includes(error.code)) {throw error;} await verify(scope, row); }
      await verify(scope, row);
      return persistence.transaction(scope, "file.write", async tx => {
        const current = await lock(tx, id);
        if (current.status === "confirmed") return { id, status: "confirmed" };
        live(current); await queryStatement(tx, "markUploaded", [id]);
        return { id, status: "uploaded" };
      });
    },
    async confirm(scope: Scope, id: string) {
      assertScope(scope, "file.write"); assertScope(scope, "file.read"); validId(id);
      const row = await inspect(scope, id);
      if (row.status === "confirmed") return { id, versionId: id };
      live(row); if (row.status !== "uploaded") throw new CloudError("FILE_STATE_INVALID");
      await verify(scope, row);
      return persistence.transaction(scope, "file.write", async tx => {
        const current = await lock(tx, id);
        if (current.status === "confirmed") return { id, versionId: id };
        live(current); if (current.status !== "uploaded") throw new CloudError("FILE_STATE_INVALID");
        await queryStatement(tx, "insertObject", [id, ...args(scope), scope.orgId ?? null, JSON.stringify({ provider: "oss", key: current.private_object_ref }),
          current.size, current.expected_hash, current.mime_type, current.origin_kind]);
        await queryStatement(tx, "insertFileVersion", [id, ...args(scope), scope.orgId ?? null, current.display_name, current.mime_type, current.origin_kind, ...actor(scope)]);
        await queryStatement(tx, "confirmUpload", [id]);
        return { id, versionId: id };
      });
    },
    async read(scope: Scope, versionId: string) {
      assertScope(scope, "file.read"); validId(versionId);
      const row = await persistence.transaction(scope, "file.read", async tx => {
        const r = (await queryStatement<{id: string; display_name: string; sha256: string; size: string; mime_type: string; private_locator: {key?: string}}>(tx, "readConfirmedFile", [...args(scope), versionId])).rows[0];
        if (!r) {throw new CloudError("FILE_NOT_FOUND");} return r;
      });
      if (row.private_locator.key !== objects.key(scope, versionId)) throw new CloudError("FILE_STATE_INVALID");
      const bytes = await collectBytes(await objects.read(scope, versionId), Number(row.size), row.sha256);
      assertScope(scope, "file.read");
      return Object.freeze({ versionId, name: row.display_name, mime: row.mime_type, size: Number(row.size), sha256: row.sha256,
        headers: Object.freeze({ "content-type": row.mime_type, "content-length": row.size, "content-disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(row.display_name), "x-content-type-options": "nosniff", "cache-control": "private, no-store" }),
        // Server-only verified bytes let Range adapters share the existing
        // bounded buffer instead of collecting the same stream a second time.
        verifiedBytes:bytes,content: bytesContent(bytes) });
    },
    async cleanup(scope: Scope, id: string) {
      assertScope(scope, "file.cleanup"); validId(id);
      const sealed = await persistence.transaction(scope, "file.cleanup", async tx => {
        const row = (await queryStatement<Intent>(tx, "cleanupLock", [...args(scope), id])).rows[0];
        if (!row) throw new CloudError("FILE_NOT_FOUND");
        if (row.status === "confirmed") return false;
        if (row.expires_at.getTime() > Date.now() && !["expired", "abandoned"].includes(row.status)) throw new CloudError("FILE_STATE_INVALID");
        checkKey(scope, row); await queryStatement(tx, "cleanupSeal", [id]); return true;
      });
      if (sealed) await objects.remove(scope, id);
      return { id, deleted: sealed };
    },
  });
}
