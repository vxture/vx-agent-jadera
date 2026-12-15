// Explicit test entry only, not imported by the application. Credentials arrive
// from stdin and are never saved or printed. Only this run's random prefix is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import pg from 'pg';
import OSS from 'ali-oss';
import {startTestCluster,createTestDatabase,dropTestDatabase} from '../test-support/pg-cluster.mjs';
import {readDdlPlan,repositoryRoot} from './data-model.mjs';
import {createOssStore} from '../dist/objects/oss.js';
import {createFileService} from '../dist/files/service.js';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {scope} from '../test-support/database-fixtures.mjs';
import {bytesContent,collectBytes} from '../dist/objects/integrity.js';
const prefix='r13-acceptance/'+randomBytes(12).toString('hex')+'/';
const cleanup=[],objects=[];let store,sa;
const result={schema:'jadera-r13-real-oss/1',date:new Date().toISOString(),status:'failed',prefix,checks:[],productionDatabaseOperations:0,bucketPolicyChanges:0,nonTestObjectOperations:0,paidModelCalls:0};
try{
 assert.deepEqual(process.argv.slice(2),['--config-stdin'],'Use explicit --config-stdin; no ambient production config fallback');
 let raw='';for await(const chunk of process.stdin){raw+=chunk;if(raw.length>65536)throw Error('Configuration too large');}
 const config=JSON.parse(raw);raw='';
 assert.equal(config.bucket,'agent-jadera-stable');assert.equal(config.region,'oss-cn-beijing');
 store=createOssStore({region:config.region,bucket:config.bucket,prefix,credentials:config.credentials,timeoutMs:15000},OSS);
 const cluster=await startTestCluster();cleanup.push(()=>cluster.close());
 const db='jadera_r12_test_liveoss_'+randomBytes(4).toString('hex'),url=await createTestDatabase(cluster.adminUrl,db);
 const admin=new pg.Client({connectionString:url});await admin.connect();cleanup.push(async()=>{await admin.end();await dropTestDatabase(cluster.adminUrl,db);});
 for(const f of readDdlPlan())await admin.query(f.sql);
 const pw=randomBytes(24).toString('hex');await admin.query("ALTER ROLE jadera_svc PASSWORD '"+pw+"'");
 const u=new URL(url);u.username='jadera_svc';u.password=pw;
 const persistence=createPostgresPersistence({connectionString:u.href,max:1});cleanup.push(()=>persistence.close());
 const service=createFileService(persistence,store),actions=['file.read','file.write','file.cleanup'];
 const a={tenantId:randomUUID(),workspaceId:randomUUID(),productId:randomUUID()},b={...a,tenantId:randomUUID()};
 sa=await scope(a,{allowedActions:actions,expiresAtMs:Date.now()+15*60_000});const sb=await scope(b,{allowedActions:actions,expiresAtMs:Date.now()+15*60_000});
 const data=Buffer.concat([Buffer.from('Jadera R1.3 synthetic exact bytes\r\n'),randomBytes(256)]),hash=createHash('sha256').update(data).digest('hex');
 const id=randomUUID(),input={id,name:'R1.3合成原件.bin',mime:'application/octet-stream',size:data.length,sha256:hash,purpose:'asset',origin:'internal'};
 objects.push({scope:sa,id});
 await service.prepare(sa,input);await service.upload(sa,id,bytesContent(data));result.checks.push('V4 private upload and verified bytes');
 assert.equal((await store.head(sa,id)).size,data.length);result.checks.push('real HEAD size');
 await service.upload(sa,id,bytesContent(data));result.checks.push('no-overwrite retry reconciled');
 await service.confirm(sa,id);await service.confirm(sa,id);result.checks.push('PG confirmation idempotent');
 const file=await service.read(sa,id);assert.deepEqual(await collectBytes(file.content,data.length,hash),data);result.checks.push('download exact SHA256/size and original bytes');
 await assert.rejects(service.read(sb,id),e=>e.code==='FILE_NOT_FOUND');result.checks.push('cross-tenant read rejected before object access');
 const anonymous=await fetch('https://'+config.bucket+'.'+config.region+'.aliyuncs.com/'+store.key(sa,id),{redirect:'error',signal:AbortSignal.timeout(15000)});await anonymous.body?.cancel();assert([401,403,404].includes(anonymous.status));result.anonymousHttp=anonymous.status;result.checks.push('unsigned original read refused');
 assert.equal((await service.cleanup(sa,id)).deleted,false);result.checks.push('confirmed original excluded from orphan cleanup');
 const orphan=randomUUID();objects.push({scope:sa,id:orphan});await service.prepare(sa,{...input,id:orphan});await service.upload(sa,orphan,bytesContent(data));
 await admin.query('ALTER TABLE document.upload_intents DISABLE TRIGGER protect_row');
 try{await admin.query("UPDATE document.upload_intents SET expires_at=now()-interval '1 second' WHERE id=$1",[orphan]);}finally{await admin.query('ALTER TABLE document.upload_intents ENABLE TRIGGER protect_row');}
 await service.cleanup(sa,orphan);await service.cleanup(sa,orphan);await assert.rejects(store.head(sa,orphan),e=>e.code==='FILE_NOT_FOUND');result.checks.push('orphan deletion and idempotent retry');
 result.status='passed';
}catch(error){result.errorCode=typeof error?.code==='string'&&/^[A-Z_]{1,60}$/.test(error.code)?error.code:'TEST_CONFIGURATION_OR_NETWORK_FAILED';}
finally{
 result.cleanupErrors=0;
 if(store)for(const obj of objects){try{await store.remove(obj.scope,obj.id);await assert.rejects(store.head(obj.scope,obj.id),e=>e.code==='FILE_NOT_FOUND');}catch{result.cleanupErrors++;}}
 for(const close of cleanup.reverse())try{await close();}catch{result.cleanupErrors++;}
 if(result.cleanupErrors)result.status='failed';
 const dir=path.join(repositoryRoot,'out/r13-evidence');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'real-oss.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result,null,2));if(result.status!=='passed')process.exitCode=1;
}
