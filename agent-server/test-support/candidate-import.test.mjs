import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import pg from 'pg';
import {startTestCluster} from './pg-cluster.mjs';
import {canonicalFixture} from './r41-fixture.mjs';
import {mapping as originalMapping} from './r4-migration-fixture.mjs';
import {readDdlPlan} from '../scripts/data-model.mjs';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {startOssFixture} from './oss-fixture.mjs';
import {candidateImportPlan,importCandidate} from '../scripts/migration/candidate.mjs';
import {provisioningTarget} from '../scripts/migration/provisioning.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
function fixture(){
 const source=canonicalFixture(),actor='usr_'+randomUUID();
 for(const c of source.containers)for(const row of c.rows.kv)row.value=row.value.replaceAll('usr_fixture',actor);
 const scopeProof=Buffer.from(JSON.stringify({signatureVerified:true,...originalMapping.scope,productId:null,productCode:'bidproposal'})),productProof=Buffer.from(JSON.stringify({sessions:[{product_id:originalMapping.scope.productId,workspace_id:originalMapping.scope.workspaceId,product_code:'bidproposal',trusted_origins:['https://jadera.ruyin.work']}]}));
 const mapping={...originalMapping,authority:{scopeReceiptHash:sha(scopeProof),productReceiptHash:sha(productProof)}};
 const now='2026-12-15T00:00:00.123456Z',workspace=mapping.scope.workspaceId;
 const c3={schema:'jadera-provisioning-export/1',rows:{app_instance:[{id:randomUUID(),workspace_id:workspace,tenant_id:null,product_code:'bidproposal',status:'provisioned',env:'prod',created_at:now,updated_at:now,provisioned_at:now}],provision_seq:[{id:randomUUID(),workspace_id:workspace,product_code:'bidproposal',last_seq:'4',updated_at:now}],webhook_delivery:[]}};
 return {source,c3,mapping,actors:[actor],scopeProof,productProof,runtimeRevision:'a'.repeat(40),image:'ghcr.io/vxture/jadera-app@sha256:'+'b'.repeat(64)};
}

test('Protected import plan rejects changed authority, unknown scope and nonterminal historical tasks',()=>{
 const input=fixture(),plan=candidateImportPlan(input);assert.equal(plan.finalFencedSnapshot,false);
 assert.throws(()=>candidateImportPlan({...input,scopeProof:Buffer.from('changed')}),{code:'CANDIDATE_IMPORT_AUTHORITY_CHANGED'});
 const wrong=structuredClone(input.c3);wrong.rows.app_instance[0].workspace_id=randomUUID();assert.throws(()=>candidateImportPlan({...input,c3:wrong}),{code:'CANDIDATE_IMPORT_SCOPE_MISMATCH'});
 const running=structuredClone(input.source);running.containers[0].rows.task_instances[0].data=JSON.stringify({state:'running'});assert.throws(()=>candidateImportPlan({...input,source:running}),{code:'CANDIDATE_IMPORT_SOURCE_UNRESOLVED'});
});

test('Candidate operator imports and replays originals, canonical history and C3 through minimum service privileges',{timeout:120000},async t=>{
 const cluster=await startTestCluster(),oss=await startOssFixture();let admin,persistence;
 t.after(async()=>{try{await persistence?.close();}finally{try{await admin?.end();}finally{await oss.close();await cluster.close();}}});
 assert.equal(cluster.ownedCluster,true);const bootstrap=new pg.Client({connectionString:cluster.adminUrl});await bootstrap.connect();await bootstrap.query('CREATE DATABASE vxturebiz_jadera_prod');await bootstrap.end();
 const adminUrl=new URL(cluster.adminUrl);adminUrl.pathname='/vxturebiz_jadera_prod';admin=new pg.Client({connectionString:adminUrl.href});await admin.connect();
 for(const ddl of readDdlPlan())await admin.query(ddl.sql);
 const password=randomUUID();await admin.query("ALTER ROLE jadera_svc PASSWORD '"+password+"'");const serviceUrl=new URL(adminUrl);serviceUrl.username='jadera_svc';serviceUrl.password=password;persistence=createPostgresPersistence({connectionString:serviceUrl.href});
 const input=fixture(),plan=candidateImportPlan(input),options={...input,plan,expectedPlanHash:plan.planHash,persistence,objects:oss.store,admin,expectedTarget:await provisioningTarget(admin)};let once=true;
 await assert.rejects(importCandidate({...options,boundary:async phase=>{if(phase==='project_committed'&&once){once=false;throw Error('lost-project-receipt');}}}),/lost-project-receipt/);
 const receipt=await importCandidate(options);assert.deepEqual(await importCandidate(options),receipt);
 assert.equal(receipt.canonical.canonicalProjects,1);assert.equal(receipt.verifiedFileReferences,1);assert.equal(receipt.provisioning.counts.app_instance,1);assert.equal(receipt.finalFencedSnapshot,false);
 assert.equal((await admin.query('SELECT count(*)::int n FROM execution.runs')).rows[0].n,0);
 assert.equal((await admin.query('SELECT tenant_id FROM vx_provision.app_instance')).rows[0].tenant_id,null);
 await assert.rejects(importCandidate({...options,expectedPlanHash:'c'.repeat(64)}),{code:'CANDIDATE_IMPORT_PLAN_CHANGED'});
 await admin.query("UPDATE proposal.projects SET name='real user changed',revision=revision+1");await assert.rejects(importCandidate(options),{code:'MIGRATION_TARGET_MODIFIED'});
});
