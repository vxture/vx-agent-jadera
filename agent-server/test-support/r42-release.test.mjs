import {planAtlasBinding,applyAtlasBinding} from '../../deploy/cloud/atlas-binding.mjs';
import {fork} from 'node:child_process';import {once} from 'node:events';
import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {randomUUID,createHmac} from 'node:crypto';import http from 'node:http';
import {environment} from './r21-fixtures.mjs';
import {planProvisioning,importProvisioning,provisioningTarget} from '../scripts/migration/provisioning.mjs';
import {receiveProvisioning} from '../dist/persistence/provisioning.js';
import {releasePlan,fileReleaseJournal,createReleaseController,rollbackPlan,releaseDigest} from '../../deploy/cloud/release.mjs';
const hash='a'.repeat(64),revision='b'.repeat(40),productUuid='0b08ade1-a81b-4a82-b70f-99ca90df077f';
test('C42 original provisioning preserves UUID lifecycle sequence and duplicate receipts on the new product',{timeout:120000},async t=>{
 const env=await environment();t.after(()=>env.close());const workspace=randomUUID(),tenant=randomUUID(),time='2026-12-10T00:00:00.000Z';
 const source={schema:'jadera-provisioning-export/1',rows:{app_instance:[{id:randomUUID(),workspace_id:workspace,tenant_id:tenant,product_code:'legacy-original',status:'deprovisioned',env:'prod',provisioned_at:time,created_at:time,updated_at:time}],provision_seq:[{id:randomUUID(),workspace_id:workspace,product_code:'legacy-original',last_seq:'2',updated_at:time}],webhook_delivery:[{id:randomUUID(),delivery_id:'original-event',type:'tenant.deprovisioned',occurred_at:time,result:'processed',created_at:time}]}},mapping={productId:productUuid,sourceProductCode:'legacy-original',targetProductCode:'jadera',authorityHash:hash,workspaces:[{workspaceId:workspace,tenantId:tenant}]},plan=planProvisioning(source,mapping),target=await provisioningTarget(env.admin),options={client:env.admin,source,plan,expectedPlanHash:plan.planHash,expectedTarget:target};
 const receipt=await importProvisioning(options);assert.deepEqual(await importProvisioning(options),receipt);assert.equal((await env.admin.query('SELECT id,status FROM vx_provision.app_instance')).rows[0].id,source.rows.app_instance[0].id);
 const secret='synthetic-cutover-c3',now=Math.floor(Date.now()/1000),send=async seq=>{const bytes=Buffer.from(JSON.stringify({id:'cutover-event-'+seq,type:'tenant.provisioned',application:'jadera',workspace_id:workspace,tenant_id:tenant,occurred_at:now,seq})),signature='t='+now+',v1='+createHmac('sha256',secret).update(now+'.').update(bytes).digest('hex');return receiveProvisioning({connectionString:env.serviceUrl,secrets:[secret]},bytes,signature,{id:null,type:null});};
 assert.equal((await send(1)).body.reason,'stale');assert.equal((await send(3)).body.reason,'processed');assert.equal((await send(3)).body.reason,'duplicate');assert.equal((await env.admin.query('SELECT last_seq FROM vx_provision.provision_seq')).rows[0].last_seq,'3');await assert.rejects(importProvisioning(options),{code:'PROVISIONING_TARGET_MODIFIED'});
 assert.throws(()=>planProvisioning(source,{...mapping,workspaces:[{workspaceId:workspace,tenantId:randomUUID()}]}),{code:'PROVISIONING_SCOPE_MISMATCH'});await assert.rejects(importProvisioning({...options,expectedTarget:{...target,database:'another'}}),{code:'PROVISIONING_TARGET_CHANGED'});
});
test('C42 nullable legacy C3 rollups preserve active and revoked records without granting tenant updates',{timeout:120000},async t=>{
 const env=await environment();t.after(()=>env.close());const active=randomUUID(),revoked=randomUUID(),tenant=randomUUID(),time='2026-12-10T00:00:00.123456+00:00',workspaces=[active,revoked];
 await env.admin.query("SET TIME ZONE 'UTC'");
 const source={schema:'jadera-provisioning-export/1',rows:{
  app_instance:workspaces.map((workspace_id,i)=>({id:randomUUID(),workspace_id,tenant_id:null,product_code:'legacy-original',status:i?'deprovisioned':'provisioned',env:'prod',provisioned_at:time,created_at:time,updated_at:time})),
  provision_seq:workspaces.map((workspace_id,i)=>({id:randomUUID(),workspace_id,product_code:'legacy-original',last_seq:i?'9007199254740993':'1',updated_at:time})),
  webhook_delivery:[{id:randomUUID(),delivery_id:'original-null-tenant',type:'tenant.deprovisioned',occurred_at:time,result:'processed',created_at:time}],
 }},mapping={productId:productUuid,sourceProductCode:'legacy-original',targetProductCode:'jadera',authorityHash:hash,workspaces:workspaces.map(workspaceId=>({workspaceId,tenantId:null}))},plan=planProvisioning(source,mapping),options={client:env.admin,source,plan,expectedPlanHash:plan.planHash,expectedTarget:await provisioningTarget(env.admin)};
 const receipt=await importProvisioning(options);assert.deepEqual(await importProvisioning(options),receipt);
 for(const table of Object.keys(plan.target)){
  const json=table==='provision_seq'?"to_jsonb(t)||jsonb_build_object('last_seq',t.last_seq::text)":'to_jsonb(t)';
  assert.deepEqual((await env.admin.query('SELECT '+json+' AS value FROM vx_provision.'+table+' t ORDER BY id')).rows.map(r=>r.value),plan.target[table]);
 }
 const equivalent=structuredClone(source);for(const table of Object.keys(equivalent.rows))for(const row of equivalent.rows[table])for(const key of ['provisioned_at','created_at','updated_at','occurred_at'])if(row[key])row[key]=row[key].replace('00:00:00.123456+00:00','08:00:00.123456+08:00');
 const equivalentPlan=planProvisioning(equivalent,mapping);await env.admin.query("SET TIME ZONE 'Asia/Shanghai'");await importProvisioning({...options,source:equivalent,plan:equivalentPlan,expectedPlanHash:equivalentPlan.planHash});
 await env.admin.query("UPDATE vx_provision.webhook_delivery SET occurred_at=occurred_at+interval '1 microsecond'");
 await assert.rejects(importProvisioning(options),{code:'PROVISIONING_TARGET_MODIFIED'});
 await env.admin.query("UPDATE vx_provision.webhook_delivery SET occurred_at=occurred_at-interval '1 microsecond'");
 assert.deepEqual(await importProvisioning(options),receipt);
 assert.equal((await env.admin.query("SELECT has_column_privilege('jadera_svc','vx_provision.app_instance','tenant_id','UPDATE') AS allowed")).rows[0].allowed,false);
 const secret='synthetic-null-c3',now=Math.floor(Date.now()/1000),send=async(workspace_id,seq,type)=>{
  const bytes=Buffer.from(JSON.stringify({id:'nullable-'+workspace_id+'-'+seq,type,application:'jadera',workspace_id,tenant_id:tenant,occurred_at:now,seq}));
  return receiveProvisioning({connectionString:env.serviceUrl,secrets:[secret]},bytes,'t='+now+',v1='+createHmac('sha256',secret).update(now+'.').update(bytes).digest('hex'),{id:null,type:null});
 };
 assert.equal((await send(revoked,1,'tenant.provisioned')).body.reason,'stale');
 assert.equal((await send(active,2,'tenant.deprovisioned')).body.reason,'processed');
 assert.equal((await send(active,2,'tenant.deprovisioned')).body.reason,'duplicate');
 const after=(await env.admin.query('SELECT id,workspace_id,tenant_id,status FROM vx_provision.app_instance ORDER BY id')).rows;
 assert(after.every(r=>r.tenant_id===null&&r.status==='deprovisioned'));
 assert.deepEqual(after.map(r=>r.id),plan.target.app_instance.map(r=>r.id));
 assert.equal((await env.admin.query('SELECT count(*)::int n FROM proposal.projects')).rows[0].n,0);
 await assert.rejects(importProvisioning(options),{code:'PROVISIONING_TARGET_MODIFIED'});
});
test('C42 real HTTP writer route and PG rows survive unknown import response, restart and delta-preserving rollback',{timeout:120000},async t=>{
 const env=await environment(),dir=await fs.mkdtemp(path.join(os.tmpdir(),'jadera-r42-'));t.after(async()=>{await env.close();assert(path.basename(dir).startsWith('jadera-r42-'));await fs.rm(dir,{recursive:true,force:true});});
 await env.admin.query('CREATE TABLE public.r42_writer_records(id uuid PRIMARY KEY,writer text NOT NULL,body text NOT NULL)');
 let oldStopped=false,candidateStopped=true,route='old',lost=true,imported=false,identity=false,ready=false,normalIdentity=false,accepted=false;let overrides={};const actions=[];
 const server=http.createServer(async(req,res)=>{const writer=route==='old'?'old':'candidate';if(writer==='candidate'&&ready&&req.url==='/acceptance'){res.end('authenticated read');return;}if(writer==='old'?oldStopped:candidateStopped){res.writeHead(503);res.end('maintenance');return;}await env.admin.query('INSERT INTO public.r42_writer_records VALUES($1,$2,$3)',[randomUUID(),writer,'original row']);res.end(writer);});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});const url='http://127.0.0.1:'+server.address().port;
 const plan=releasePlan({sourceRevision:'c'.repeat(40),candidateRevision:revision,image:'ghcr.io/vxture/jadera-app@sha256:'+hash,sourceFingerprint:hash,migrationPlanHash:hash,configurationHash:hash,platformPlanHash:hash,rollbackArtifactHash:hash,productCode:'jadera',productUuid,finalProtocolClient:'jadera',sourceDatabase:'source_store',targetDatabase:'target_store'});
 const observe=async()=>({observedAt:new Date().toISOString(),oldStopped,candidateStopped,inFlight:0,unknownCalls:0,sourceFingerprint:hash,migrationPlanHash:hash,migrationVerified:imported,provisioningVerified:imported,productCode:'jadera',productUuid,protocolClient:identity?'jadera':'original-client',platformPlanHash:hash,atlasVerified:identity,documentsDrained:identity,oldTicketsExpired:identity,commercialContinuityVerified:identity,candidateRevision:revision,image:plan.image,configurationHash:hash,readiness:ready?'ready':'unavailable',releaseMode:candidateStopped?'read-only':'active',activeConfigurationVerified:!candidateStopped,normalIdentityVerified:normalIdentity,route,routeRevision:route==='candidate'?revision:plan.sourceRevision,onlineAcceptanceVerified:accepted,currentWriterCount:Number(!oldStopped)+Number(!candidateStopped),...overrides});
 const perform=async step=>{actions.push(step);switch(step){case 'fence':oldStopped=true;candidateStopped=true;break;case 'import':imported=true;if(lost){lost=false;throw new Error('lost-import-response');}break;case 'identity':identity=true;break;case 'candidate':ready=true;break;case 'route':route='candidate';break;case 'enable':candidateStopped=false;break;case 'verify':assert.equal(await (await fetch(url)).text(),'candidate');accepted=true;break;}};
 const journal=fileReleaseJournal(dir),controller=()=>createReleaseController({journal,observe,perform});assert.equal(await (await fetch(url)).text(),'old');await controller().advance(plan,plan.planHash);assert.equal((await fetch(url)).status,503);
 await assert.rejects(controller().advance(plan,plan.planHash),/lost-import-response/);await assert.rejects(controller().advance(plan,plan.planHash),{code:'RELEASE_OUTCOME_UNKNOWN'});assert.equal(actions.filter(a=>a==='import').length,1);assert.equal((await controller().reconcile(plan,plan.planHash)).reconciled,true);
 overrides={sourceFingerprint:'f'.repeat(64)};await assert.rejects(controller().advance(plan,plan.planHash),{code:'RELEASE_MIGRATION_CHANGED'});overrides={};
 overrides={observedAt:'2000-01-01T00:00:00.000Z'};await assert.rejects(controller().advance(plan,plan.planHash),{code:'RELEASE_OBSERVATION_STALE'});overrides={};
 for(let i=0;i<2;i++)await controller().advance(plan,plan.planHash);
 overrides={releaseMode:'active'};await assert.rejects(controller().advance(plan,plan.planHash),{code:'RELEASE_ROUTE_NOT_READ_ONLY'});overrides={};
 await controller().advance(plan,plan.planHash);
 await assert.rejects(controller().advance(plan,plan.planHash),{code:'RELEASE_NORMAL_IDENTITY_UNVERIFIED'});
 assert.equal((await fetch(url)).status,503);
 assert.equal(await (await fetch(url+'/acceptance')).text(),'authenticated read');normalIdentity=true;
 await controller().advance(plan,plan.planHash);
 overrides={currentWriterCount:2};await assert.rejects(controller().advance(plan,plan.planHash),{code:'RELEASE_ACTIVE_WRITER_CHANGED'});overrides={};
 await controller().advance(plan,plan.planHash);assert.equal((await controller().advance(plan,plan.planHash)).complete,true);assert.equal(await (await fetch(url)).text(),'candidate');
 oldStopped=true;candidateStopped=true;const rows=(await env.admin.query('SELECT writer,body FROM public.r42_writer_records ORDER BY writer')).rows;assert(rows.some(r=>r.writer==='old'));assert(rows.some(r=>r.writer==='candidate'));const newWrites=rows.filter(r=>r.writer==='candidate').length,base={...await observe(),newWrites};assert.equal(rollbackPlan(plan,base).ready,false);const delta=rollbackPlan(plan,{...base,deltaHash:releaseDigest(rows),deltaVerified:true});assert.equal(delta.ready,true);assert.equal(delta.enableOldWriter,false);assert.equal(delta.restoreOverNewData,false);assert.equal((await fetch(url)).status,503);
});

 test('C42 killed operator leaves a locked pending receipt and reconciles the committed effect without replay',{timeout:30000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'jadera-r42-')),plan=releasePlan({sourceRevision:'c'.repeat(40),candidateRevision:revision,image:'ghcr.io/vxture/jadera-app@sha256:'+hash,sourceFingerprint:hash,migrationPlanHash:hash,configurationHash:hash,platformPlanHash:hash,rollbackArtifactHash:hash,productCode:'jadera',productUuid,finalProtocolClient:'jadera',sourceDatabase:'source_store',targetDatabase:'target_store'});
 t.after(async()=>{assert(path.basename(dir).startsWith('jadera-r42-'));await fs.rm(dir,{recursive:true,force:true});});await fs.writeFile(path.join(dir,'observation.json'),JSON.stringify({observedAt:new Date().toISOString(),oldStopped:false,candidateStopped:true,inFlight:0,unknownCalls:0}));
 const child=fork(new URL('./r42-process.mjs',import.meta.url),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill();});const boundary=once(child,'message');child.send({directory:dir,plan});await boundary;const journal=fileReleaseJournal(dir),lock=await journal.inspectLock();await assert.rejects(journal.recoverLock(lock),{code:'RELEASE_OWNER_STILL_ALIVE'});const ended=once(child,'exit');child.kill('SIGKILL');await ended;
 let performed=0;const controller=createReleaseController({journal,observe:async()=>JSON.parse(await fs.readFile(path.join(dir,'observation.json'),'utf8')),perform:async()=>{performed++;}});await assert.rejects(controller.advance(plan,plan.planHash),{code:'RELEASE_OPERATION_BUSY'});await journal.recoverLock(lock);assert.equal((await controller.reconcile(plan,plan.planHash)).reconciled,true);assert.equal(performed,0);assert.equal((await journal.read()).records[0].status,'succeeded');
 });

 test('C42 exact Atlas active bindings change only product code and preserve identities and historical rows',{timeout:120000},async t=>{
 const env=await environment();t.after(()=>env.close());await env.admin.query('CREATE SCHEMA model;CREATE TABLE model.product_endpoint_grants(id uuid PRIMARY KEY,product_code text NOT NULL,endpoint_code text NOT NULL,application_id uuid,application_type text,is_active boolean,reason text,expires_at timestamptz,created_by uuid,updated_by uuid,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),deleted_at timestamptz)');
 const ids=Array.from({length:12},()=>randomUUID());for(const [i,id]of ids.entries())await env.admin.query('INSERT INTO model.product_endpoint_grants(id,product_code,endpoint_code,is_active) VALUES($1,$2,$3,true)',[id,'bidproposal','endpoint-'+i]);const historical=randomUUID();await env.admin.query('INSERT INTO model.product_endpoint_grants(id,product_code,endpoint_code,is_active) VALUES($1,$2,$3,false)',[historical,'bidproposal','old-historical']);
 const old=(await env.admin.query('SELECT to_jsonb(g) value FROM model.product_endpoint_grants g WHERE id=$1',[historical])).rows[0].value,plan=await planAtlasBinding(env.admin,hash);const changed=structuredClone(plan);changed.rows[0].endpoint_code='changed';await assert.rejects(applyAtlasBinding(env.admin,changed,plan.planHash),{code:'ATLAS_BINDING_PLAN_CHANGED'});
 const first=await applyAtlasBinding(env.admin,plan,plan.planHash);assert.deepEqual(await applyAtlasBinding(env.admin,plan,plan.planHash),first);assert.equal(first.activeBindings,12);assert.deepEqual((await env.admin.query('SELECT to_jsonb(g) value FROM model.product_endpoint_grants g WHERE id=$1',[historical])).rows[0].value,old);
 await env.admin.query('UPDATE model.product_endpoint_grants SET endpoint_code=$2 WHERE id=$1',[ids[0],'other']);await assert.rejects(applyAtlasBinding(env.admin,plan,plan.planHash),{code:'ATLAS_BINDING_SOURCE_CHANGED'});
 });
