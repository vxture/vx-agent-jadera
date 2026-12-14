import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import {startTestCluster,createTestDatabase,dropTestDatabase} from './pg-cluster.mjs';
import {repositoryRoot,readDdlPlan} from '../scripts/data-model.mjs';

test('Reviewed DDL driver: real PG fresh install, immutable replay, interrupted receipt and unadopted DB fail closed',{timeout:240000},async t=>{
 const cluster=await startTestCluster(),name='jadera_r12_test_ddl_'+randomBytes(4).toString('hex');
 const url=await createTestDatabase(cluster.adminUrl,name),admin=new pg.Client({connectionString:url});await admin.connect();
 const parent=fs.realpathSync(os.tmpdir()),stage=fs.mkdtempSync(path.join(parent,'jadera-ddl-test-'));
 t.after(async()=>{await admin.end();await dropTestDatabase(cluster.adminUrl,name);await cluster.close();assert.equal(path.dirname(stage),parent);fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:100});});
 const portable=p=>p.replaceAll('\\','/'),ddl=path.join(stage,'ddl'),bin=path.join(stage,'bin'),envFile=path.join(stage,'protected.env');fs.mkdirSync(bin);
 fs.cpSync(path.join(repositoryRoot,'deploy/database/ddl'),ddl,{recursive:true});
 const password=randomBytes(24).toString('hex');await admin.query("CREATE ROLE bidproposal_svc LOGIN PASSWORD '"+password+"'");
 fs.writeFileSync(envFile,'# Protected synthetic test configuration; existing credential is preserved.\n');
 const source=fs.readFileSync(path.join(repositoryRoot,'deploy/database/apply.sh'),'utf8');
 fs.writeFileSync(path.join(stage,'apply.sh'),source.replace('ENV_FILE=/srv/md0/jadera/etc/.env','ENV_FILE="'+portable(envFile)+'"').replace('/tmp/jadera-ddl.lock',portable(path.join(stage,'ddl.lock'))));
 fs.writeFileSync(path.join(bin,'docker'),`#!/usr/bin/env bash
set -euo pipefail
if [ "$1" = ps ]; then if [ "\${JADERA_TEST_WRITER:-}" = active ]; then echo jadera-app; fi; exit 0; fi
test "$1" = exec; test "$3" = jadera-db; test "$4" = psql
shift 8
exec "$JADERA_TEST_PSQL" -d "$JADERA_TEST_DATABASE" "$@"
`,{mode:0o700});
 // Git Bash has no flock. Only the host lock primitive is emulated on Windows;
 // the exact SQL, ledger, filesystem hashes and password/grant checks use PG16.
 if(process.platform==='win32')fs.writeFileSync(path.join(bin,'flock'),'#!/usr/bin/env bash\nexit 0\n',{mode:0o700});
 const target=new URL(url),bash=process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'bash';
 const invoke=extra=>spawnSync(bash,[portable(path.join(stage,'apply.sh'))],{cwd:repositoryRoot,windowsHide:true,encoding:'utf8',timeout:90000,env:{...process.env,PATH:portable(bin)+path.delimiter+process.env.PATH,PGHOST:target.hostname,PGPORT:target.port,PGUSER:decodeURIComponent(target.username),PGPASSWORD:decodeURIComponent(target.password),JADERA_TEST_PSQL:process.env.R12_PG_BIN?portable(path.join(process.env.R12_PG_BIN,'psql'+(process.platform==='win32'?'.exe':''))):'psql',JADERA_TEST_DATABASE:name,JADERA_DDL_DIR:portable(ddl),JADERA_DDL_ACTION:'apply',JADERA_SOURCE_REVISION:'a'.repeat(40),JADERA_EXPECTED_INCREMENTS:String(readDdlPlan().length-3),...extra}});
 const writer=invoke({JADERA_TEST_WRITER:'active'});assert.notEqual(writer.status,0);assert.match(writer.stdout,/Stop the Jadera writer/);
 const first=invoke();assert.equal(first.status,0,first.stdout+'\n'+first.stderr);
 assert.equal((await admin.query("SELECT count(*)::int n FROM jadera_migration.ddl_journal WHERE status='applied'")).rows[0].n,readDdlPlan().length);
 assert.equal((await admin.query("SELECT has_table_privilege('jadera_svc','jadera_migration.ddl_journal','SELECT,INSERT,UPDATE,DELETE') allowed")).rows[0].allowed,false);
 const stored=(await admin.query("SELECT rolpassword FROM pg_authid WHERE rolname='jadera_svc'")).rows[0].rolpassword;
 assert.equal(invoke().status,0);assert.equal((await admin.query("SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'bidproposal%'")).rows[0].n,0);
 assert.equal((await admin.query("SELECT rolpassword FROM pg_authid WHERE rolname='jadera_svc'")).rows[0].rolpassword===stored,true);
 fs.appendFileSync(path.join(ddl,'00_baseline.sql'),'\n-- synthetic changed checksum\n');const changed=invoke();assert.notEqual(changed.status,0);assert.match(changed.stdout,/Changed or interrupted DDL/);
 fs.copyFileSync(path.join(repositoryRoot,'deploy/database/ddl/00_baseline.sql'),path.join(ddl,'00_baseline.sql'));
 await admin.query("UPDATE jadera_migration.ddl_journal SET status='started',applied_at=NULL WHERE file_name='incr/0013_jadera_runtime_identity.sql'");
 const interrupted=invoke();assert.notEqual(interrupted.status,0);assert.match(interrupted.stdout,/Changed or interrupted DDL/);
 assert.equal((await admin.query("SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'bidproposal%'")).rows[0].n,0);
 await admin.query('DROP TABLE jadera_migration.ddl_journal');const unadopted=invoke();assert.notEqual(unadopted.status,0);assert.match(unadopted.stdout,/reviewed checksum-adoption receipt/);
});

test('Candidate DDL uses a distinct actual PostgreSQL instance and preserves the running source role',{timeout:240000},async t=>{
 const source=await startTestCluster(),target=await startTestCluster(),sourceDb=new pg.Client({connectionString:source.adminUrl}),targetDb=new pg.Client({connectionString:target.adminUrl});await sourceDb.connect();await targetDb.connect();
 const parent=fs.realpathSync(os.tmpdir()),stage=fs.mkdtempSync(path.join(parent,'jadera-candidate-ddl-test-'));t.after(async()=>{await sourceDb.end();await targetDb.end();await source.close();await target.close();assert.equal(path.dirname(stage),parent);fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:100});});
 const password=randomBytes(24).toString('hex');for(const db of [sourceDb,targetDb])await db.query("CREATE ROLE bidproposal_svc LOGIN PASSWORD '"+password+"'");const before=(await sourceDb.query("SELECT rolpassword FROM pg_authid WHERE rolname='bidproposal_svc'")).rows[0].rolpassword;
 const portable=p=>p.replaceAll('\\','/'),ddl=path.join(stage,'ddl'),bin=path.join(stage,'bin'),envFile=path.join(stage,'protected.env');fs.mkdirSync(bin);fs.cpSync(path.join(repositoryRoot,'deploy/database/ddl'),ddl,{recursive:true});fs.writeFileSync(envFile,'# Synthetic protected configuration\n');
 let script=fs.readFileSync(path.join(repositoryRoot,'deploy/database/apply.sh'),'utf8').replace('ENV_FILE=/srv/md0/jadera/candidate/etc/cloud.env','ENV_FILE="'+portable(envFile)+'"').replace('/tmp/jadera-ddl.lock',portable(path.join(stage,'ddl.lock')));fs.writeFileSync(path.join(stage,'apply.sh'),script);
 const plan='a'.repeat(64),sourceId='b'.repeat(64),targetId='c'.repeat(64);
 fs.writeFileSync(path.join(bin,'docker'),`#!/usr/bin/env bash
set -euo pipefail
if [ "$1" = inspect ]; then
  if [[ "$3" == *vxture.jadera.target* ]]; then echo candidate
  elif [[ "$3" == *vxture.jadera.plan* ]]; then echo "\${JADERA_TEST_LABEL_HASH:-${plan}}"
  elif [[ "$3" == *vxture.jadera.source-db* ]]; then echo '${sourceId}'
  elif [[ "$3" == *Mounts* ]]; then echo "\${JADERA_TEST_MOUNT:-/srv/md0/jadera/candidate/data/db}"
  elif [ "$4" = jadera-db ]; then echo '${sourceId}'
  else echo '${targetId}'; fi; exit 0
fi
if [ "$1" = ps ]; then if [ "\${JADERA_TEST_CANDIDATE_WRITER:-}" = active ]; then echo jadera-candidate-app; fi; exit 0; fi
test "$1" = exec; name="$3"; shift 8
if [ "$name" = jadera-db ] || [ "\${JADERA_TEST_SAME_INSTANCE:-}" = yes ]; then
 exec "$JADERA_TEST_PSQL" -d "$JADERA_TEST_SOURCE" "$@"
else
 exec "$JADERA_TEST_PSQL" -d "$JADERA_TEST_TARGET" "$@"
fi
`,{mode:0o700});
 if(process.platform==='win32')fs.writeFileSync(path.join(bin,'flock'),'#!/usr/bin/env bash\nexit 0\n',{mode:0o700});
 const invoke=extra=>spawnSync(process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'bash',[portable(path.join(stage,'apply.sh'))],{cwd:repositoryRoot,windowsHide:true,encoding:'utf8',timeout:90000,env:{...process.env,PATH:portable(bin)+path.delimiter+process.env.PATH,JADERA_DDL_TARGET:'candidate',JADERA_CANDIDATE_PLAN_HASH:plan,JADERA_TEST_SOURCE:source.adminUrl,JADERA_TEST_TARGET:target.adminUrl,JADERA_TEST_PSQL:process.env.R12_PG_BIN?portable(path.join(process.env.R12_PG_BIN,'psql'+(process.platform==='win32'?'.exe':''))):'psql',JADERA_DDL_DIR:portable(ddl),JADERA_DDL_ACTION:'apply',JADERA_SOURCE_REVISION:'d'.repeat(40),JADERA_EXPECTED_INCREMENTS:String(readDdlPlan().length-3),...extra}});
 for(const extra of [{JADERA_TEST_LABEL_HASH:'e'.repeat(64)},{JADERA_TEST_MOUNT:'/srv/md0/jadera/data/db'},{JADERA_TEST_SAME_INSTANCE:'yes'},{JADERA_TEST_CANDIDATE_WRITER:'active'}]){const result=invoke(extra);assert.notEqual(result.status,0,result.stdout+result.stderr);assert.equal((await targetDb.query("SELECT to_regclass('jadera_migration.ddl_journal') name")).rows[0].name,null);}
 const first=invoke();assert.equal(first.status,0,first.stdout+'\n'+first.stderr);assert.equal((await targetDb.query("SELECT count(*)::int n FROM jadera_migration.ddl_journal WHERE status='applied'")).rows[0].n,readDdlPlan().length);
 assert.equal((await sourceDb.query("SELECT rolpassword FROM pg_authid WHERE rolname='bidproposal_svc'")).rows[0].rolpassword,before);assert.equal((await sourceDb.query("SELECT count(*)::int n FROM pg_roles WHERE rolname='jadera_svc'")).rows[0].n,0);assert.equal((await targetDb.query("SELECT count(*)::int n FROM pg_roles WHERE rolname='jadera_svc'")).rows[0].n,1);
 assert.equal(invoke({JADERA_DDL_ACTION:'verify'}).status,0);fs.appendFileSync(path.join(ddl,'00_baseline.sql'),'\n-- changed candidate bytes\n');assert.notEqual(invoke({JADERA_DDL_ACTION:'verify'}).status,0);
});
