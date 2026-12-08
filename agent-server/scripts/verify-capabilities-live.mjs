// Explicit live acceptance. Secrets arrive only in stdin; ordinary CI never runs this.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createHttpPort} from '../dist/platform/http.js';
import {createJwtVerifier} from '../dist/platform/jwt.js';
import {createServiceIdentity} from '../dist/platform/identity.js';
import {readEntitlement} from '../dist/platform/policy.js';
import {authorizeScope} from '../dist/scope.js';
import {createAtlas} from '../dist/capabilities/atlas.js';
import {createRunos} from '../dist/capabilities/runos.js';
import {createIntegration} from '../dist/integration.js';
import {createFileService} from '../dist/files/service.js';
import {createExecutionArtifactStore} from '../dist/execution/artifacts.js';
import {digest} from '../dist/execution/contracts.js';
import {environment,command} from '../test-support/r21-fixtures.mjs';
import {startOssFixture} from '../test-support/oss-fixture.mjs';
const result={schema:'jadera-r22-live-acceptance/1',date:new Date().toISOString(),status:'failed',productionBusinessWrites:0,productionDdl:0,modelCalls:0,toolInvokes:0,credentialsPrinted:false};
let env,oss;
try{
 assert.deepEqual(process.argv.slice(2),['--config-stdin']);
 let raw='';for await(const chunk of process.stdin){raw+=chunk;if(Buffer.byteLength(raw)>65536)throw Error('Configuration too large');}
 const config=JSON.parse(raw);raw='';
 assert.equal(config.workspaceId,'00000000-0000-4000-a000-000000000210');assert.equal(config.productCode,'bidproposal');
 result.stage='verify_signed_tickets';
 const issuerHttp=createHttpPort(config.issuer),verify=createJwtVerifier(issuerHttp,config.issuer,'/oidc/jwks');
 const proof=await verify(config.tokens.vxture,'vxture');assert.equal(proof.mode,'service');assert.equal(proof.act.sub,config.productCode);assert.equal(proof.workspace_id,config.workspaceId);
 for(const aud of ['atlas','runos']){const c=await verify(config.tokens[aud],aud);assert.equal(c.tenant_id,proof.tenant_id);assert.equal(c.workspace_id,proof.workspace_id);assert.equal(c.act.sub,config.productCode);}
 const mesh={verifiedTunnel:config.verifiedTunnel===true,encryptedMeshHosts:['100.76.219.48','100.100.197.42']};
 const platform=createHttpPort(config.platform,mesh),atlasHttp=createHttpPort(config.atlas,mesh),runosHttp=createHttpPort(config.runos,mesh);
 result.stage='current_entitlement';
 await readEntitlement(platform,config.tokens.vxture,proof.workspace_id,config.productCode);
 result.stage='isolated_data';
 env=await environment();oss=await startOssFixture();
 const binding={tenantId:proof.tenant_id,workspaceId:proof.workspace_id,productId:randomUUID()};
 const actions=['execution.read','execution.control','execution.work','capability.invoke','file.read','file.write'];
 const policy={async evaluate(){await readEntitlement(platform,config.tokens.vxture,binding.workspaceId,config.productCode);return {...binding,orgId:proof.org_id??null,allowedActions:actions,authzRevision:1,expiresAtMs:Math.min(proof.exp*1000,Date.now()+60000)};}};
 const identity=createServiceIdentity(verify,{audience:'vxture',productCode:config.productCode,serviceActor:'r22-acceptance'},policy,{kind:'service',id:'r22-acceptance'});
 const getScope=()=>authorizeScope(identity,{value:config.tokens.vxture},{workspaceId:binding.workspaceId,productId:binding.productId,action:'execution.work'});
 const f=await env.fixture({binding,grant:{allowedActions:actions,mode:'service',actor:{kind:'service',id:'r22-acceptance'},requestedBy:{kind:'service',id:'r22-acceptance'}}});
 const scope=await getScope(),store=createExecutionArtifactStore(createFileService(f.persistence,oss.store));
 const uri='data:text/html;base64,'+Buffer.from('<html><body><h1>R22 synthetic acceptance</h1><p>R22_OK</p></body></html>').toString('base64');
 const source={uri},sourceId=await store.save(scope,randomUUID(),source);
 const resolved=JSON.parse(fs.readFileSync(path.resolve('../out/r22-evidence/live-markitdown-resolve.json'),'utf8')).runosDiscover.schema.result.structuredContent;
 const operation=resolved.contract.operations.find(o=>o.operation==='convert_to_markdown');
 assert.equal(resolved.version,'1.0.0');assert.equal(operation.riskLevel,'read');assert.equal(operation.interactionMode,'sync');
 const tool={name:'convert_document',capabilityId:resolved.capability_id,version:resolved.version,operation:operation.operation,inputSchema:operation.inputSchema,outputSchema:operation.outputSchema,description:'Convert the supplied synthetic HTML data URI to Markdown. Call exactly once.'};
 const schema={type:'object',properties:{verified:{type:'boolean'},answer:{type:'string',maxLength:100}},required:['verified','answer'],additionalProperties:false};
 const atlas=createAtlas(atlasHttp),runos=createRunos(runosHttp);
 const services={token:async aud=>config.tokens[aud],atlas:async(...args)=>{assert(result.modelCalls<2);result.modelCalls++;return atlas(...args);},runos:async(name,...args)=>{if(name==='runos_invoke'){assert(result.toolInvokes<1);result.toolInvokes++;}return runos(name,...args);}};
 const integration=createIntegration({persistence:f.persistence,artifacts:store,getScope,services,binding:{endpointCode:'chat/default',version:'atlas854e3fd9',maxTokens:256,maxRounds:2,outputSchema:schema,tools:[tool],purpose:'acceptance',thinking:'off'},registry:{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true&&v.answer==='R22_OK'}},budget:{calls:3,input:4000,output:1024},
 context:async(_request,scope)=>[{role:'system',content:'Synthetic integration test. First call convert_document once with the exact URI from the user. After its result return only {"verified":true,"answer":"R22_OK"}. Do not repeat the tool or perform other work.'},{role:'user',content:(await store.load(scope,sourceId,digest(source))).uri}],authorizeTool:async(_scope,args)=>{assert.equal(args.uri,uri);}});
 const started=await integration.control(command('start',f.plan));result.runId=started.runId;
 result.stage='execute_chain';
 await integration.tick('r22_live');const current=await integration.read(started.runId);
 result.state=current.state;result.calls=current.calls;result.progress=current.steps.map(s=>s.attempt);
 const calls=(await env.admin.query('SELECT provider,status,request_ref,provider_receipt_ref,usage FROM execution.provider_calls WHERE run_id=$1 ORDER BY created_at',[started.runId])).rows;
 result.receipts=calls;result.context={workspaceId:binding.workspaceId,tenantId:binding.tenantId,commercialProductCode:config.productCode,dataProductBinding:'isolated synthetic UUID; existing commercial identity unchanged'};
 result.localData='owned temporary PostgreSQL and official OSS SDK loopback fixture';
 assert.equal(current.state,'succeeded');assert.equal(result.modelCalls,2);assert.equal(result.toolInvokes,1);assert(calls.every(c=>c.status==='succeeded'));
 const atlasUsage=calls.filter(c=>c.provider==='atlas').map(c=>c.usage);assert(atlasUsage.every(Boolean));
 const input=atlasUsage.reduce((s,u)=>s+u.promptTokens,0),output=atlasUsage.reduce((s,u)=>s+u.completionTokens,0);assert(input<=4000&&output<=1024);
 result.usage={inputTokens:input,outputTokens:output,upstreamCostCny:(input*2+output*8)/1000000,pricing:'DeepSeek Flash live price rule; upstream cost, not a platform invoice'};
 result.status='passed';
}catch(error){result.errorCode=typeof error.code==='string'?error.code:'ACCEPTANCE_FAILED';}
finally{
 try{if(env)await env.close();if(oss)await oss.close();result.cleanup='passed';}catch{result.cleanup='failed';result.status='failed';}
 const destination=path.resolve('../out/r22-evidence/live-acceptance-results.json');fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));if(result.status!=='passed')process.exitCode=1;
}
