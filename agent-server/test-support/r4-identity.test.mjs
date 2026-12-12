import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,randomUUID} from 'node:crypto';import pg from 'pg';
import {startTestCluster,createTestDatabase,dropTestDatabase} from './pg-cluster.mjs';import {seedAll} from './database-fixtures.mjs';
import {readDdlPlan,readModel} from '../scripts/data-model.mjs';import {inspectDatabase} from '../scripts/check-database.mjs';
test('Jadera identity migration preserves role OIDs, SCRAM credential, every scoped row and grants',{timeout:90000},async t=>{
 const cluster=await startTestCluster(),name='jadera_r12_test_identity_'+randomBytes(4).toString('hex'),url=await createTestDatabase(cluster.adminUrl,name),admin=new pg.Client({connectionString:url});await admin.connect();t.after(async()=>{await admin.end();await dropTestDatabase(cluster.adminUrl,name);await cluster.close();});
 const ddl=readDdlPlan(),identity=ddl.find(f=>f.name.startsWith('incr/0013_'));assert(identity);for(const f of ddl.filter(f=>f!==identity))await admin.query(f.sql);
 const password=randomBytes(24).toString('hex');await admin.query("ALTER ROLE bidproposal_svc PASSWORD '"+password+"'");
 const before=(await admin.query("SELECT oid::text,rolname,rolpassword FROM pg_authid WHERE rolname IN ('bidproposal_svc','bidproposal_domain_owner') ORDER BY rolname")).rows;
 const seeded=await seedAll(admin,readModel()),counts=Object.fromEntries(await Promise.all(readModel().tables.map(async t=>{const full=t.schema+'.'+t.name;return [full,(await admin.query('SELECT count(*)::int AS n FROM '+full)).rows[0].n];})));
 const workspace=randomUUID(),tenant=randomUUID();
 const instance=(await admin.query("INSERT INTO vx_provision.app_instance(workspace_id,tenant_id,product_code,status) VALUES($1,$2,'bidproposal','deprovisioned') RETURNING *",[workspace,tenant])).rows[0];
 const watermark=(await admin.query("INSERT INTO vx_provision.provision_seq(workspace_id,product_code,last_seq) VALUES($1,'bidproposal',2147483648) RETURNING *",[workspace])).rows[0];
 await admin.query(identity.sql);const after=(await admin.query("SELECT oid::text,rolname,rolpassword FROM pg_authid WHERE rolname IN ('jadera_svc','jadera_domain_owner') ORDER BY rolname")).rows;
 assert.deepEqual((await admin.query('SELECT * FROM vx_provision.app_instance WHERE id=$1',[instance.id])).rows[0],{...instance,product_code:'jadera'});
 assert.deepEqual((await admin.query('SELECT * FROM vx_provision.provision_seq WHERE id=$1',[watermark.id])).rows[0],{...watermark,product_code:'jadera'});
 assert.equal(before.length,2);assert.equal(after.length,2);for(const old of before){const current=after.find(r=>r.rolname===old.rolname.replace('bidproposal','jadera'));assert(current);assert.equal(current.oid,old.oid);assert.equal(current.rolpassword===old.rolpassword,true,'Stored credential must be identical');}
 assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_roles WHERE rolname LIKE 'bidproposal%' ")).rows[0].n,0);
 assert.equal((await inspectDatabase(admin)).tables,77);for(const [table,n] of Object.entries(counts))assert.equal((await admin.query('SELECT count(*)::int AS n FROM '+table)).rows[0].n,n);
 const serviceUrl=new URL(url);serviceUrl.username='jadera_svc';serviceUrl.password=password;const service=new pg.Client({connectionString:serviceUrl.href});await service.connect();try{assert.equal((await service.query('SELECT current_user AS name')).rows[0].name,'jadera_svc');await service.query('BEGIN');const project=seeded.rows.get('proposal.projects');await service.query("SELECT set_config('jadera.tenant_id',$1,true),set_config('jadera.workspace_id',$2,true),set_config('jadera.product_id',$3,true)",[project.tenant_id,project.workspace_id,project.product_id]);assert.equal((await service.query('SELECT count(*)::int AS n FROM proposal.projects')).rows[0].n,1);await service.query("SELECT set_config('jadera.tenant_id','10000000-0000-4000-a000-000000000099',true)");assert.equal((await service.query('SELECT count(*)::int AS n FROM proposal.projects')).rows[0].n,0);}finally{await service.query('ROLLBACK');await service.end();}
 await admin.query(identity.sql);assert.equal((await inspectDatabase(admin)).tables,77);
 await admin.query('CREATE ROLE bidproposal_svc');await assert.rejects(admin.query(identity.sql),/Conflicting runtime role/);await admin.query('ROLLBACK');assert.equal((await inspectDatabase(admin)).tables,77);await admin.query('DROP ROLE bidproposal_svc');
 await admin.query("INSERT INTO vx_provision.app_instance(workspace_id,tenant_id,product_code,status) VALUES($1,$2,'bidproposal','provisioned')",[workspace,tenant]);
 await assert.rejects(admin.query(identity.sql),/Conflicting provisioning identities/);await admin.query('ROLLBACK');
 assert.equal((await admin.query('SELECT status FROM vx_provision.app_instance WHERE id=$1',[instance.id])).rows[0].status,'deprovisioned');
});
