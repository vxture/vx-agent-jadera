import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID,createHash} from 'node:crypto';
import {r31Environment} from './r31-fixtures.mjs';
import {writingFixture} from './r34-fixtures.mjs';
import {sqlScope} from './database-fixtures.mjs';
import {executionSql} from '../dist/execution/sql.js';
import {proposalSql} from '../dist/proposals/sql.js';
import {tenderSql} from '../dist/tender/sql.js';
import {writingSql} from '../dist/writing/sql.js';

test('Fact confirmation commits while project/version controls await its tender lock; deferred FKs preserve isolation',{timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await writingFixture(env,{chapters:1,material:true});await f.prepare();
 const file=f.value.files.find(x=>x.purpose==='asset'),hash=createHash('sha256').update('synthetic fact').digest('hex');
 for(const [name,statement,args] of [
  ['execution project',executionSql.exLockProject,[f.projectId]],
  ['proposal project',proposalSql.prProjectLock,[f.projectId]],
  ['execution version',executionSql.exVersion,[f.projectId,f.versionId]],
  ['proposal version',proposalSql.prVersionLock,[f.projectId,f.versionId]],
 ])await t.test(name,async()=>{
  const fact=new pg.Client({connectionString:env.serviceUrl}),control=new pg.Client({connectionString:env.serviceUrl});await fact.connect();await control.connect();
  try{
   for(const client of [fact,control]){await client.query('BEGIN');await sqlScope(client,f.scope);await client.query("SET LOCAL statement_timeout='5s';SET LOCAL lock_timeout='4s'");}
   await fact.query(tenderSql.tdLock,[f.projectId,f.versionId]);await fact.query(writingSql.wrLock,[f.projectId,f.versionId]);
   const input={id:randomUUID(),tenant_id:f.scope.tenantId,workspace_id:f.scope.workspaceId,product_id:f.scope.productId,org_id:null,project_id:f.projectId,compilation_version_id:f.versionId,file_version_id:file.fileVersionId,fact_kind:'enterprise',subject:'合成测试企业',quote:'synthetic fact',quote_hash:hash,file_hash:hash,requirements:[],valid_until:null,actor_kind:'user',actor_ref:f.scope.actor.id};
   await fact.query(writingSql.wrInsert_fact,[JSON.stringify(input)]);
   await control.query(statement,args);
   const waiting=control.query(tenderSql.tdLock,[f.projectId,f.versionId]).then(()=>control.query('COMMIT'));
   const saving=fact.query('COMMIT');
   const outcomes=await Promise.allSettled([waiting,saving]);assert(outcomes.every(v=>v.status==='fulfilled'),JSON.stringify(outcomes.map(v=>v.status==='rejected'?{code:v.reason.code}:v.status)));
   assert.equal((await env.admin.query('SELECT count(*)::int n FROM proposal.writing_facts WHERE id=$1',[input.id])).rows[0].n,1);
   // Control/configuration writers must still exclude each other.
   for(const client of [fact,control]){await client.query('BEGIN');await sqlScope(client,f.scope);await client.query("SET LOCAL lock_timeout='100ms'");}
   await fact.query(statement,args);await assert.rejects(control.query(statement,args),{code:'55P03'});
  }finally{await fact.query('ROLLBACK').catch(()=>{});await control.query('ROLLBACK').catch(()=>{});await fact.end();await control.end();}
 });
});
