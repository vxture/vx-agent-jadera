import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {startTestCluster,createTestDatabase,dropTestDatabase} from './pg-cluster.mjs';
import {readDdlPlan,readModel,repositoryRoot} from '../scripts/data-model.mjs';
import {inspectDatabase} from '../scripts/check-database.mjs';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createFileService} from '../dist/files/service.js';
import {scope,A,B,sqlScope} from './database-fixtures.mjs';
import {bytesContent,collectBytes} from '../dist/objects/integrity.js';
import {startOssFixture} from './oss-fixture.mjs';
import {errorEnvelope} from '../dist/errors.js';

const code=c=>e=>e?.code===c,sha=b=>createHash('sha256').update(b).digest('hex');
test('R1.3 PG and official OSS SDK HTTP protocol acceptance',{timeout:120_000},async t=>{
 const cluster=await startTestCluster(),name='jadera_r12_test_files_'+randomBytes(4).toString('hex'),url=await createTestDatabase(cluster.adminUrl,name);
 const admin=new pg.Client({connectionString:url});await admin.connect();
 const fixture=await startOssFixture();let persistence;
 t.after(async()=>{if(persistence)await persistence.close();await fixture.close();await admin.end();await dropTestDatabase(cluster.adminUrl,name);await cluster.close();});
 for(const f of readDdlPlan())await admin.query(f.sql);
 const pw=randomBytes(24).toString('hex');await admin.query("ALTER ROLE bidproposal_svc PASSWORD '"+pw+"'");
 const serviceUrl=new URL(url);serviceUrl.username='bidproposal_svc';serviceUrl.password=pw;
 persistence=createPostgresPersistence({connectionString:serviceUrl.href,max:1});
 const service=createFileService(persistence,fixture.store),actions=['file.read','file.write','file.cleanup'];
 const sa=await scope(A,{allowedActions:actions}),sb=await scope(B,{allowedActions:actions});
 const sample=Buffer.from('Jadera R1.3 原件\r\n\x00\xff','utf8');
 const input=(b=sample)=>({id:randomUUID(),name:'询价函 原件.docx',mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',sha256:sha(b),size:b.length,purpose:'main',origin:'external'});
 const cases=[];const run=async(id,title,fn)=>t.test(id+' '+title,async()=>{await fn();cases.push({id,title});});
 const base=input();
 await run('F01','prepare is idempotent and changed metadata conflicts',async()=>{const a=await service.prepare(sa,base),b=await service.prepare(sa,base);assert.deepEqual(a,b);await assert.rejects(service.prepare(sa,{...base,purpose:'asset'}),code('REVISION_CONFLICT'));});
 await run('F02','unconfirmed bytes are not readable',async()=>{await assert.rejects(service.read(sa,base.id),code('FILE_NOT_FOUND'));await assert.rejects(service.confirm(sa,base.id),code('FILE_STATE_INVALID'));});
 await run('F03','wrong hash or length never sends a PUT',async()=>{const before=fixture.requests.length;await assert.rejects(service.upload(sa,base.id,bytesContent(Buffer.from('bad'))),code('FILE_INTEGRITY_FAILED'));assert.equal(fixture.requests.length,before);});
 await run('F04','real SDK V4 PUT uses private ACL and no overwrite',async()=>{await service.upload(sa,base.id,bytesContent(sample));const put=fixture.requests.find(r=>r.method==='PUT');assert(put.v4);assert.equal(put.acl,'private');assert.equal(put.forbidOverwrite,'true');assert.deepEqual(fixture.records.get(fixture.store.key(sa,base.id)),sample);assert.equal((await fixture.store.head(sa,base.id)).size,sample.length);});
 await run('F05','upload is not version confirmation',async()=>{assert.equal((await admin.query('SELECT count(*)::int AS n FROM document.file_versions')).rows[0].n,0);await assert.rejects(service.read(sa,base.id),code('FILE_NOT_FOUND'));});
 await run('F06','concurrent confirmation creates exactly one version',async()=>{const result=await Promise.all([service.confirm(sa,base.id),service.confirm(sa,base.id)]);assert.deepEqual(result[0],result[1]);assert.equal((await admin.query('SELECT count(*)::int AS n FROM document.file_versions WHERE upload_intent_id=$1',[base.id])).rows[0].n,1);});
 await run('F07','download is original exact bytes with safe Chinese filename',async()=>{const file=await service.read(sa,base.id);assert.deepEqual(await collectBytes(file.content,base.size,base.sha256),sample);assert.equal(file.mime,base.mime);assert(file.headers['content-disposition'].includes(encodeURIComponent(base.name)));assert.equal(file.headers['x-content-type-options'],'nosniff');});
 await run('F08','cross tenant/workspace/product fails before storage request',async()=>{for(const binding of [{...A,tenantId:B.tenantId},{...A,workspaceId:B.workspaceId},{...A,productId:randomUUID()}]){const s=await scope(binding,{allowedActions:actions}),before=fixture.requests.length;await assert.rejects(service.read(s,base.id),code('FILE_NOT_FOUND'));await assert.rejects(service.upload(s,base.id,bytesContent(sample)),code('FILE_NOT_FOUND'));assert.equal(fixture.requests.length,before);}});
 await run('F09','other actor cannot hijack a pending intent',async()=>{const s=await scope(A,{allowedActions:actions,actor:{kind:'user',id:'usr_other'}});const before=fixture.requests.length;await assert.rejects(service.prepare(s,base),code('FILE_NOT_FOUND'));assert.equal(fixture.requests.length,before);});
 await run('F10','same hash in another tenant uses distinct object and version',async()=>{const b=input();await service.prepare(sb,b);await service.upload(sb,b.id,bytesContent(sample));await service.confirm(sb,b.id);assert.notEqual(fixture.store.key(sa,base.id),fixture.store.key(sb,b.id));assert.deepEqual(await collectBytes((await service.read(sb,b.id)).content,b.size,b.sha256),sample);});
 await run('F11','lost PUT response is reconciled by actual bytes',async()=>{const b=input();await service.prepare(sa,b);fixture.fault.losePut=true;await service.upload(sa,b.id,bytesContent(sample));await service.confirm(sa,b.id);assert.equal((await service.read(sa,b.id)).sha256,b.sha256);});
 await run('F12','existing object is never overwritten by retry',async()=>{const b=input();await service.prepare(sa,b);await service.upload(sa,b.id,bytesContent(sample));await service.upload(sa,b.id,bytesContent(sample));await service.confirm(sa,b.id);assert.deepEqual(fixture.records.get(fixture.store.key(sa,b.id)),sample);});
 await run('F13','storage corruption cannot be confirmed or returned',async()=>{const b=input();await service.prepare(sa,b);await service.upload(sa,b.id,bytesContent(sample));fixture.fault.corruptGet=true;try{await assert.rejects(service.confirm(sa,b.id),code('FILE_INTEGRITY_FAILED'));await assert.rejects(service.read(sa,base.id),code('FILE_INTEGRITY_FAILED'));}finally{fixture.fault.corruptGet=false;}});
 const expire=async id=>{await admin.query('ALTER TABLE document.upload_intents DISABLE TRIGGER protect_row');try{await admin.query("UPDATE document.upload_intents SET expires_at=now()-interval '1 second' WHERE id=$1",[id]);}finally{await admin.query('ALTER TABLE document.upload_intents ENABLE TRIGGER protect_row');}};
 await run('F14','expired intent is sealed before cleanup and cannot confirm',async()=>{const b=input();await service.prepare(sa,b);await service.upload(sa,b.id,bytesContent(sample));await expire(b.id);await assert.rejects(service.confirm(sa,b.id),code('FILE_STATE_INVALID'));assert.equal((await service.cleanup(sa,b.id)).deleted,true);await assert.rejects(service.upload(sa,b.id,bytesContent(sample)),code('FILE_STATE_INVALID'));});
 await run('F15','failed delete remains sealed and cleanup is reentrant',async()=>{const b=input();await service.prepare(sa,b);await service.upload(sa,b.id,bytesContent(sample));await expire(b.id);fixture.fault.failDelete=true;try{await assert.rejects(service.cleanup(sa,b.id),code('OBJECT_FAILED'));}finally{fixture.fault.failDelete=false;}assert.equal((await admin.query('SELECT status FROM document.upload_intents WHERE id=$1',[b.id])).rows[0].status,'abandoned');await service.cleanup(sa,b.id);await service.cleanup(sa,b.id);assert(!fixture.records.has(fixture.store.key(sa,b.id)));});
 await run('F16','confirmed bytes are immune to orphan cleanup',async()=>{const before=fixture.requests.length;assert.equal((await service.cleanup(sa,base.id)).deleted,false);assert.equal(fixture.requests.length,before);assert(fixture.records.has(fixture.store.key(sa,base.id)));});
 await run('F17','read-only grants cannot upload or delete',async()=>{const readOnly=await scope(A,{allowedActions:['file.read']});await assert.rejects(service.prepare(readOnly,input()),code('FORBIDDEN'));await assert.rejects(service.cleanup(readOnly,base.id),code('FORBIDDEN'));});
 await run('F18','bad names and missing/unsafe inputs reject before effects',async()=>{for(const bad of [{name:'../a'},{name:'a\r\nb'},{size:64*1024*1024+1},{mime:'text/html\r\nx:1'},{sha256:'bad'}])await assert.rejects(service.prepare(sa,{...input(),...bad}),code('CONTRACT_INVALID'));});
 await run('F19','metadata, receipt and terminal upload states are protected by database',async()=>{const c=new pg.Client({connectionString:serviceUrl.href});await c.connect();try{
  await assert.rejects(c.query('UPDATE document.upload_intents SET display_name=display_name'),e=>e.code==='42501');await assert.rejects(c.query('UPDATE document.file_versions SET upload_intent_id=upload_intent_id'),e=>e.code==='42501');
  const pending=input();await service.prepare(sa,pending);
  for(const [id,status] of [[base.id,'prepared'],[pending.id,'confirmed']]){
   await c.query('BEGIN');await sqlScope(c,A);try{await assert.rejects(c.query('UPDATE document.upload_intents SET status=$2,revision=revision+1 WHERE id=$1',[id,status]),e=>e.code==='23514');}finally{await c.query('ROLLBACK');}
  }
 }finally{await c.end();}});
 await run('F20','missing object has no invented content and no secret in errors',async()=>{const key=fixture.store.key(sa,base.id),saved=fixture.records.get(key);fixture.records.delete(key);try{const e=await service.read(sa,base.id).catch(e=>e);assert.equal(e.code,'FILE_NOT_FOUND');assert(!JSON.stringify(errorEnvelope(e,'fixture')).includes('fixture-not-a-credential'));}finally{fixture.records.set(key,saved);}});
 await run('F21','confirmation failure rolls back object metadata and can resume',async()=>{
  const b=input();await service.prepare(sa,b);await service.upload(sa,b.id,bytesContent(sample));
  await admin.query("CREATE FUNCTION document.fixture_fail_confirm() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic rollback' USING ERRCODE='23514'; END $$; CREATE TRIGGER fixture_fail_confirm BEFORE INSERT ON document.file_versions FOR EACH ROW EXECUTE FUNCTION document.fixture_fail_confirm()");
  try{await assert.rejects(service.confirm(sa,b.id),code('CONTRACT_INVALID'));assert.equal((await admin.query('SELECT count(*)::int AS n FROM document.file_objects WHERE id=$1',[b.id])).rows[0].n,0);assert.equal((await admin.query('SELECT status FROM document.upload_intents WHERE id=$1',[b.id])).rows[0].status,'uploaded');}
  finally{await admin.query('DROP TRIGGER fixture_fail_confirm ON document.file_versions; DROP FUNCTION document.fixture_fail_confirm()');}
  await service.confirm(sa,b.id);
 });
 await run('F22','cleanup during network verification cannot yield a confirmed file',async()=>{
  const b=input();await service.prepare(sa,b);await service.upload(sa,b.id,bytesContent(sample));
  let started,release;const reached=new Promise(r=>started=r),unblock=new Promise(r=>release=r);fixture.fault.holdGet={started,release:unblock};
  const confirming=service.confirm(sa,b.id).then(()=>null,e=>e);
  await reached;await expire(b.id);await service.cleanup(sa,b.id);release();
  const e=await confirming;assert(['FILE_STATE_INVALID','FILE_NOT_FOUND'].includes(e?.code));assert.equal((await admin.query('SELECT count(*)::int AS n FROM document.file_versions WHERE id=$1',[b.id])).rows[0].n,0);
 });
 await run('F23','late PUT after cleanup is removed by a later cleanup pass',async()=>{const b=input();await service.prepare(sa,b);await expire(b.id);await service.cleanup(sa,b.id);await fixture.store.put(sa,b.id,sample,b.mime);assert(fixture.records.has(fixture.store.key(sa,b.id)));await service.cleanup(sa,b.id);assert(!fixture.records.has(fixture.store.key(sa,b.id)));});
 await run('F24','final catalog and causal file metadata remain valid',async()=>{const catalog=await inspectDatabase(admin,readModel());assert.equal(catalog.columns,readModel().tables.reduce((n,t)=>n+t.columns.length,0));assert.equal(cases.length,23);const out={schema:'jadera-r13-files-acceptance/1',date:new Date().toISOString(),kind:'actual PG16 + local HTTP official OSS SDK V4; not real cloud',catalog:{tables:catalog.tables,columns:catalog.columns,foreignKeys:catalog.foreignKeys},cases:[...cases,{id:'F24',title:'catalog and receipts'}],requests:fixture.requests.length,allPutV4:fixture.requests.filter(r=>r.method==='PUT').every(r=>r.v4&&r.acl==='private'&&r.forbidOverwrite==='true'),productionOperations:0,paidModelCalls:0};fs.mkdirSync(path.join(repositoryRoot,'out/r13-evidence'),{recursive:true});fs.writeFileSync(path.join(repositoryRoot,'out/r13-evidence/files-results.json'),JSON.stringify(out,null,2)+'\n');});
});
