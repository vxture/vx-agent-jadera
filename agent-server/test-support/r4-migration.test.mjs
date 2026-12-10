import test from 'node:test';import assert from 'node:assert/strict';
import {environment} from './r21-fixtures.mjs';import {scope} from './database-fixtures.mjs';
import {createFileService} from '../dist/files/service.js';import {probePostgresReadiness} from '../dist/persistence/postgres.js';
import {startOssFixture} from './oss-fixture.mjs';import {fixture,mapping} from './r4-migration-fixture.mjs';
import {planMigration} from '../scripts/migration/manifest.mjs';import {preserveMigration,verifyPreservation} from '../scripts/migration/preserve.mjs';
test('M41 isolated PG/OSS preservation survives lost upload response and restart; C42 catalog drift fails readiness',{timeout:90000},async t=>{
 const env=await environment(),oss=await startOssFixture();t.after(async()=>{await oss.close();await env.close();});const f=await env.fixture({binding:mapping.scope,grant:{allowedActions:['file.read','file.write']}}),files=createFileService(f.persistence,oss.store),value=fixture(),plan=planMigration(value,[mapping]);
 assert.deepEqual(await probePostgresReadiness({connectionString:env.serviceUrl}),{ready:true});
 await env.admin.query('REVOKE INSERT ON vx_provision.webhook_delivery FROM bidproposal_svc');await assert.rejects(probePostgresReadiness({connectionString:env.serviceUrl}));await env.admin.query('GRANT INSERT ON vx_provision.webhook_delivery TO bidproposal_svc');
 await env.admin.query('ALTER TABLE proposal.projects NO FORCE ROW LEVEL SECURITY');await assert.rejects(probePostgresReadiness({connectionString:env.serviceUrl}));await env.admin.query('ALTER TABLE proposal.projects FORCE ROW LEVEL SECURITY');
 await env.admin.query('ALTER TABLE proposal.projects ADD COLUMN readiness_drift text');await assert.rejects(probePostgresReadiness({connectionString:env.serviceUrl}));await env.admin.query('ALTER TABLE proposal.projects DROP COLUMN readiness_drift');
 const options={value,plan,expectedPlanHash:plan.planHash,scope:f.scope,files};let cut=false;
 await assert.rejects(preserveMigration({...options,boundary:async phase=>{if(phase==='uploaded'&&!cut){cut=true;throw Error('lost-response');}}}),/lost-response/);
 const count=oss.records.size,receipt=await preserveMigration(options);assert.equal(oss.records.size,count+1);assert.equal(receipt.preserved.length,2);assert.equal(receipt.canonicalMaterialized,false);assert.equal(receipt.productionReady,false);
 assert.deepEqual(await preserveMigration(options),receipt);assert.equal(oss.records.size,2);assert.equal((await verifyPreservation({receipt,scope:f.scope,files})).verified,true);
 const other=await scope({...mapping.scope,tenantId:'10000000-0000-4000-a000-000000000002'},{allowedActions:['file.read','file.write']});await assert.rejects(preserveMigration({...options,scope:other}),{code:'MIGRATION_SCOPE_MISMATCH'});await assert.rejects(files.read(other,receipt.preserved[0].id),{code:'FILE_NOT_FOUND'});await assert.rejects(verifyPreservation({receipt,scope:other,files}),{code:'MIGRATION_SCOPE_MISMATCH'});
 const counts=await env.admin.query('SELECT (SELECT count(*)::int FROM execution.runs) AS runs,(SELECT count(*)::int FROM document.file_versions) AS files');assert.equal(counts.rows[0].runs,0);assert.equal(counts.rows[0].files,2);
 assert.deepEqual(await probePostgresReadiness({connectionString:env.serviceUrl}),{ready:true});
});
