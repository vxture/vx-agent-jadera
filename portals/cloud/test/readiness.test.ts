import test from 'node:test';import assert from 'node:assert/strict';
import {inspectReadiness,liveness} from '../server/readiness';
import {aiReadiness,authorizeAiBudget,readAiPolicy} from '../server/ai-policy';
import {tenderBudget} from '../../../agent-server/dist/tender/workflow.js';
const env={JADERA_CLOUD_ORIGIN:'https://jadera.ruyin.work',JADERA_CLOUD_ISSUER:'https://accounts.vxture.com',JADERA_CLOUD_PLATFORM_ORIGIN:'https://platform.example.invalid',JADERA_CLOUD_CLIENT_SECRET:'private-value',JADERA_CLOUD_PRODUCT_ID:'0b08ade1-a81b-4a82-b70f-99ca90df077f',JADERA_CLOUD_DATABASE_URL:'private-value',JADERA_CLOUD_REDIS_URL:'private-value',JADERA_CLOUD_SESSION_KEY:'a'.repeat(64),JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({prefix:'r4-test/',credentials:{accessKeyId:'private-value',accessKeySecret:'private-value'}}),JADERA_CLOUD_READINESS_OBJECT:'private-value'};
Object.assign(env,{JADERA_CLOUD_PROVISION_WEBHOOK_SECRET:'synthetic-provision-secret'});
test('C42 health reports truthful provenance and readiness never guesses configured dependencies',async()=>{assert.equal(liveness({}).revision,'unknown');let calls=0;const probe=async()=>{calls++;},probes={postgres:probe,redis:probe,objects:probe};const v=await inspectReadiness({},probes);assert.equal(v.status,'unavailable');assert.equal(calls,0);const ok=await inspectReadiness(env,probes);assert.equal(ok.status,'ready');assert.equal(calls,3);assert.equal(ok.capabilities.conversion,'not_configured');assert(!JSON.stringify(ok).includes('private-value'));});
test('C42 dependency errors expose neither credentials nor invented readiness',async()=>{for(const failure of ['postgres','redis','objects']){const p=Object.fromEntries(['postgres','redis','objects'].map(k=>[k,async()=>{if(k===failure)throw Error('private-token-database-url');}])) as Record<'postgres'|'redis'|'objects',()=>Promise<void>>;const v=await inspectReadiness(env,p);assert.equal(v.status,'unavailable');assert.equal(v.dependencies[failure],'unavailable');assert(!JSON.stringify(v).includes('private-token'));}});
test('C42 configuration rejects invented product IDs, short vault keys and plaintext public identity',async()=>{let calls=0;const probe=async()=>{calls++;};for(const change of [{JADERA_CLOUD_PRODUCT_ID:'jadera'},{JADERA_CLOUD_SESSION_KEY:'aa'},{JADERA_CLOUD_ISSUER:'http://accounts.vxture.com'},{JADERA_CLOUD_PLATFORM_ORIGIN:'https://user:secret@platform.example.invalid'}]){const v=await inspectReadiness({...env,...change},{postgres:probe,redis:probe,objects:probe});assert.equal(v.status,'unavailable');assert.equal(v.dependencies.configuration,'invalid');}assert.equal(calls,0);});

test('Current Jadera admission rejects legacy or unrelated clients before probing dependencies',async()=>{let calls=0;const probe=async()=>{calls++;};for(const client of ['bidproposal','bidproposal-beta','other','']){const result=await inspectReadiness({...env,JADERA_CLOUD_CLIENT_ID:client},{postgres:probe,redis:probe,objects:probe});assert.equal(result.dependencies.configuration,'invalid');assert.equal(result.status,'unavailable');}assert.equal(calls,0);});

test('Readiness shares explicit private mesh admission validation with the runtime',async()=>{const probes={postgres:async()=>{},redis:async()=>{},objects:async()=>{}},origin='http://100.76.0.1:8080';assert.equal((await inspectReadiness({...env,JADERA_CLOUD_PLATFORM_ORIGIN:origin},probes)).dependencies.configuration,'invalid');assert.equal((await inspectReadiness({...env,JADERA_CLOUD_PLATFORM_ORIGIN:origin,JADERA_CLOUD_PLATFORM_MESH_HOST:'100.76.0.1'},probes)).status,'ready');});

test('Read-only cutover retains readiness, but unknown deployment mode fails closed',async()=>{
 const probes={postgres:async()=>{},redis:async()=>{},objects:async()=>{}};
 const current=await inspectReadiness({...env,JADERA_CLOUD_RELEASE_MODE:'read-only'},probes);
 assert.equal(current.status,'ready');
 assert.equal(current.releaseMode,'read-only');
 const invalid=await inspectReadiness({...env,JADERA_CLOUD_RELEASE_MODE:'readonly'},probes);
 assert.equal(invalid.status,'unavailable');
 assert.equal(invalid.dependencies.configuration,'invalid');
});

test('AI readiness preserves technical health and exposes absent parser costs', async()=>{
 const probes={postgres:async()=>{},redis:async()=>{},objects:async()=>{}};
 const policy={revision:'pricing-1',validUntil:new Date(Date.now()+3_600_000).toISOString(),inputPerMillion:2,outputPerMillion:8,maxTotalCny:1};
 const active={...env,JADERA_CLOUD_TENDER_WORKER_ENABLED:'true',JADERA_CLOUD_ATLAS_ORIGIN:'https://atlas.example.invalid',JADERA_CLOUD_RUNOS_ORIGIN:'https://runos.example.invalid',
  JADERA_CLOUD_AI_ENDPOINT:'chat/default',JADERA_CLOUD_AI_POLICY_REVISION:policy.revision,JADERA_CLOUD_AI_COST_POLICY:JSON.stringify(policy)};
 const parsed=readAiPolicy(active);
 assert.doesNotThrow(()=>authorizeAiBudget(parsed,tenderBudget,0));
 assert.throws(()=>authorizeAiBudget(parsed,tenderBudget,1),{code:'EXECUTION_BUDGET_EXHAUSTED'});
 assert.equal(aiReadiness(active),'atlas_only');
 const fullBudget={calls:5,input:65536,output:8192,providers:{atlas:4,runos:1}};
 const withParser={...active,JADERA_CLOUD_AI_COST_POLICY:JSON.stringify({...policy,contentBudget:fullBudget,runosMaxUnitCny:0.1})};
 assert.equal(aiReadiness(withParser),'configured_not_attested');
 const refused={...active,JADERA_CLOUD_AI_COST_POLICY:JSON.stringify({...policy,runosMaxUnitCny:1})};
 assert.equal(aiReadiness(refused),'invalid');
 assert.equal((await inspectReadiness(refused,probes)).status,'ready');
 assert.equal((await inspectReadiness({...refused,JADERA_CLOUD_RELEASE_MODE:'read-only'},probes)).capabilities.ai,'disabled');
 for(const change of [{revision:'wrong'},{validUntil:new Date(Date.now()-1).toISOString()},{runosMaxUnitCny:null},{runosMaxUnitCny:'0'}]) {
  assert.equal(aiReadiness({...active,JADERA_CLOUD_AI_COST_POLICY:JSON.stringify({...policy,...change})}),'invalid');
 }
});
