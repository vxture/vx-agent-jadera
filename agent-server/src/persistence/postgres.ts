import {DOMAIN_SCHEMA} from './schema.js';
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import type { Pool, PoolClient } from "pg";
import type { PersistencePort, TransactionContext } from "../ports.js";
import { CloudError, TransactionRollbackConflict } from "../errors.js";
import { assertScope, type Scope } from "../scope.js";
import { issueTransaction, revokeTransaction } from "./session.js";

export interface PostgresOptions {
  readonly connectionString: string;
  readonly max?: number;
  readonly transactionTimeoutMs?: number;
  readonly readOnly?: boolean;
  /** Server-only SQLSTATE diagnostic. Never receives statements, values or credentials. */
  readonly observeFailure?: (sqlState:string)=>void;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isDatabaseUuid(value: unknown): value is string { return typeof value === "string" && uuid.test(value); }
/** C3's only connection factory; no generic SQL surface is exposed to HTTP. */
export function createProvisioningPool(connectionString:string):Pool {
 const u=new URL(connectionString);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname||!u.port||u.username!=='jadera_svc'||!u.password||u.pathname.length<2||u.search)throw new CloudError('CONTRACT_INVALID');
 const pool=new pg.Pool({connectionString:u.href,max:1,connectionTimeoutMillis:2500,query_timeout:5000,application_name:'jadera-c3'});pool.on('error',()=>{});return pool;
}
function validateScope(scope: Scope, action: string): void {
  assertScope(scope, action);
  if (![scope.tenantId, scope.workspaceId, scope.productId].every(isDatabaseUuid)
    || scope.orgId != null && !isDatabaseUuid(scope.orgId)) throw new CloudError("SCOPE_INVALID");
}
function persistenceError(error: unknown): CloudError {
  if (error instanceof CloudError) return error;
  const code: unknown = error && typeof error === "object" ? Object.getOwnPropertyDescriptor(error, "code")?.value : undefined;
  if (code === "42501") return new CloudError("FORBIDDEN");
  if (typeof code === "string" && ["23502", "23503", "23514", "22P02", "22003"].includes(code)) return new CloudError("CONTRACT_INVALID");
  if (code === "23505") return new CloudError("REVISION_CONFLICT");
  if (code === "40P01") return new TransactionRollbackConflict();
  return new CloudError("PERSISTENCE_FAILED");
}

/** Explicit composition only. Never reads DATABASE_URL/PG* or starts a scheduler. */
export function createPostgresPersistence(options: PostgresOptions) {
  let url: URL;
  try { url = new URL(options.connectionString); } catch { throw new CloudError("CONTRACT_INVALID"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.port || !url.username || !url.password || url.pathname.length < 2)
    throw new CloudError("CONTRACT_INVALID");
  const max = options.max ?? 4, timeout = options.transactionTimeoutMs ?? 10_000;
  if (!Number.isInteger(max) || max < 1 || max > 32 || !Number.isInteger(timeout) || timeout < 100 || timeout > 60_000)
    throw new CloudError("CONTRACT_INVALID");
  const pool = new pg.Pool({ connectionString: url.href, max, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10_000, application_name: "jadera-agent-server" });
  // An idle socket error discards the connection in pg-pool. Do not crash or log credentials.
  pool.on("error", () => {});
  return createPersistenceWithPool(pool, timeout, options.observeFailure, options.readOnly);
}

/** Trusted backend injection for deterministic transport failure tests, never a wire parameter. */
export function createPersistenceWithPool(pool: Pick<Pool, "connect" | "end">, timeout: number, observeFailure?: (sqlState:string)=>void, readOnly = false) {
  const current = new AsyncLocalStorage<TransactionContext>();
  let closed = false;
  const port: PersistencePort = Object.freeze({
    configured: true,
    async transaction<T>(scope: Scope, action: string, work: (context: TransactionContext) => Promise<T>): Promise<T> {
      validateScope(scope, action);
      if (closed || current.getStore()) throw new CloudError("TRANSACTION_INVALID");
      let client: PoolClient | undefined, began = false, broken = false, committing=false;
      const onConnectionError = () => { broken = true; };
      const context = Object.freeze({ scope });
      try {
        client = await pool.connect();
        client.on("error", onConnectionError);
        validateScope(scope, action);
        const identity = (await client.query("SELECT current_user AS name, rolsuper, rolbypassrls FROM pg_catalog.pg_roles WHERE rolname=current_user")).rows[0] as {name:string;rolsuper:boolean;rolbypassrls:boolean} | undefined;
        if (!identity || identity.name !== "jadera_svc" || identity.rolsuper || identity.rolbypassrls) throw new CloudError("FORBIDDEN");
        await client.query(readOnly ? "BEGIN READ ONLY" : "BEGIN"); began = true;
        await client.query("SELECT set_config('jadera.tenant_id',$1,true),set_config('jadera.workspace_id',$2,true),set_config('jadera.product_id',$3,true),set_config('search_path','pg_catalog',true),set_config('row_security','on',true),set_config('statement_timeout',$4,true),set_config('lock_timeout',$4,true),set_config('idle_in_transaction_session_timeout',$4,true)", [scope.tenantId, scope.workspaceId, scope.productId, String(timeout)]);
        await client.query("SELECT set_config('jadera.actor_kind',$1,true),set_config('jadera.actor_ref',$2,true)",[scope.actor.kind,scope.actor.id]);
        issueTransaction(context, client, action);
        const result = await current.run(context, () => work(context));
        if (broken) throw new CloudError("PERSISTENCE_FAILED");
        validateScope(scope, action);
        revokeTransaction(context);
        committing=true;
        const commit = await client.query("COMMIT"); began = false;
        if (commit.command !== "COMMIT") throw new CloudError("PERSISTENCE_FAILED");
        return result;
      } catch (error) {
        const sqlState=error&&typeof error==='object'?Object.getOwnPropertyDescriptor(error,'code')?.value:undefined;
        if(typeof sqlState==='string'&&/^[A-Z0-9]{5}$/.test(sqlState))try{observeFailure?.(sqlState);}catch{ /* Diagnostics cannot change rollback or error classification. */ }
        if(committing)broken=true;
        if (client && began) {
          try { await client.query("ROLLBACK"); began = false; } catch { broken = true; }
        } else if (client) broken = true;
        throw persistenceError(error);
      } finally {
        revokeTransaction(context);
        // A failed BEGIN/transport or rollback cannot re-enter the pool as healthy.
        if (client) {
          client.removeListener("error", onConnectionError);
          client.release(broken || began);
        }
      }
    },
  });
  return Object.freeze({ ...port, async close() { if (!closed) { closed = true; await pool.end(); } } });
}

/** Explicit host readiness checks catalog metadata only; no tenant data or ambient configuration. */
export async function probePostgresReadiness(options:{connectionString:string}){
 let u:URL;try{u=new URL(options.connectionString);}catch{throw new CloudError('DEPENDENCY_UNAVAILABLE');}
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname||!u.port||u.username!=='jadera_svc'||!u.password||u.pathname.length<2)throw new CloudError('DEPENDENCY_UNAVAILABLE');
 const pool=new pg.Pool({connectionString:u.href,max:1,connectionTimeoutMillis:2500,query_timeout:4000,application_name:'jadera-readiness'});
 try{const c=await pool.connect();try{const role=(await c.query("SELECT current_user AS name,rolsuper,rolbypassrls FROM pg_catalog.pg_roles WHERE rolname=current_user")).rows[0];if(role?.name!=='jadera_svc'||role.rolsuper||role.rolbypassrls)throw new CloudError('FORBIDDEN');const r=(await c.query("SELECT count(*)::int AS tables,sum((SELECT count(*) FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped))::int AS columns,bool_and(c.relrowsecurity AND c.relforcerowsecurity AND pg_catalog.has_table_privilege(current_user,c.oid,'SELECT')) AS isolated FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('proposal','document','execution') AND c.relkind='r'")).rows[0];if(r?.tables!==DOMAIN_SCHEMA.tables||r.columns!==DOMAIN_SCHEMA.columns||!r.isolated)throw new CloudError('DEPENDENCY_UNAVAILABLE');const c3=(await c.query("SELECT count(*)::int AS tables,bool_and(pg_catalog.has_table_privilege(current_user,c.oid,'SELECT') AND pg_catalog.has_table_privilege(current_user,c.oid,'INSERT') AND CASE WHEN c.relname='app_instance' THEN pg_catalog.has_column_privilege(current_user,c.oid,'status','UPDATE') WHEN c.relname='provision_seq' THEN pg_catalog.has_column_privilege(current_user,c.oid,'last_seq','UPDATE') ELSE true END) AS allowed FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='vx_provision' AND c.relname IN ('app_instance','webhook_delivery','provision_seq') AND c.relkind='r'")).rows[0];if(c3?.tables!==3||!c3.allowed)throw new CloudError('DEPENDENCY_UNAVAILABLE');return {ready:true};}finally{c.release();}}catch(e){if(e instanceof CloudError)throw e;throw new CloudError('DEPENDENCY_UNAVAILABLE');}finally{await pool.end();}
}
