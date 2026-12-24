import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createHttpPort} from '../dist/platform/http.js';
import {createJwtVerifier} from '../dist/platform/jwt.js';
import {createPlatformIdentity,createTokenExchange,createServiceIdentity,createUserRenewal} from '../dist/platform/identity.js';
import {createSessionPolicy,readEntitlement,entitlementDeadline} from '../dist/platform/policy.js';
import {authorizeScope,assertScope} from '../dist/scope.js';
import {createAtlas,readAtlas} from '../dist/capabilities/atlas.js';
import {createRunos,verifySkill} from '../dist/capabilities/runos.js';
import {conforms} from '../dist/capabilities/schema.js';
import {protocolFixture,inputSchema} from '../test-support/r22-protocol-fixture.mjs';
const binding={tenantId:randomUUID(),workspaceId:randomUUID(),productId:randomUUID()};
const actions=['execution.read','execution.control','execution.work','execution.delegate','capability.invoke','file.read','file.write'];
async function fixture(t){
 const f=await protocolFixture(binding);t.after(()=>f.close());
 const http=createHttpPort(f.origin,{loopbackTest:true}),verify=createJwtVerifier(http,f.origin,'/jwks');
 const context={...binding,orgId:null,memberActive:true,accountActive:true,authzRevision:1,actions,validUntil:Date.now()+60000};
 const policy=createSessionPolicy(http,{id:'jadera',secret:f.secret},async()=>context);
 const identity=createPlatformIdentity(verify,'jadera',policy);
 const scope=await authorizeScope(identity,{value:f.jwt()},{workspaceId:binding.workspaceId,productId:binding.productId,action:'execution.work'});
 return {...f,http,verify,scope,context,identity};
}
test('AC02 RS256 issuer/audience/expiry/alg rejection and unknown-kid rotation use actual HTTP JWKS',async t=>{
 const f=await fixture(t);assert.equal((await f.verify(f.jwt(),'jadera')).sub,'usr_fixture');
 for(const token of [f.jwt({exp:0}),f.jwt({iss:'wrong'}),f.jwt({},'wrong'),f.jwt({},'bidproposal'),f.jwt({},'jadera',{alg:'HS256'})])await assert.rejects(f.verify(token,'jadera'));
 f.rotate();assert.equal((await f.verify(f.jwt(),'jadera')).sub,'usr_fixture');
});
test('AC03/05 actual session policy rejects stale sessions, removed membership and wrong workspace',async t=>{
 const f=await fixture(t),auth=()=>authorizeScope(f.identity,{value:f.jwt()},{workspaceId:binding.workspaceId,productId:binding.productId,action:'execution.work'});
 assert.equal(f.scope.tenantId,binding.tenantId);assert.equal(f.scope.orgId,undefined);
 f.flags.valid=false;await assert.rejects(auth());f.flags.valid=true;
 f.context.memberActive=false;await assert.rejects(auth());f.context.memberActive=true;
 f.context.validUntil=0;await assert.rejects(auth());
});

test('AC05 C2 binds the response to its workspace/product and accepts bundled-only coverage',async t=>{
 const f=await fixture(t),read=()=>readEntitlement(f.http,'synthetic',binding.workspaceId,'jadera');
 assert.equal((await read()).tier,'starter');
 f.flags.entitlement={...f.flags.entitlement,workspace_id:randomUUID()};await assert.rejects(read(),e=>e.code==='SCOPE_MISMATCH');
 for(const product of ['other','bidproposal']){f.flags.entitlement={...f.flags.entitlement,workspace_id:binding.workspaceId,product};await assert.rejects(read(),e=>e.code==='SCOPE_MISMATCH');}
 f.flags.entitlement={workspace_id:binding.workspaceId,product:'jadera',status:null,tier:null,bundled:true};assert.equal((await read()).bundled,true);
 f.flags.entitlement={...f.flags.entitlement,bundled:false};await assert.rejects(read(),e=>e.code==='FORBIDDEN');
 f.flags.entitlement={...f.flags.entitlement,bundled:'true'};await assert.rejects(read(),e=>e.code==='CAPABILITY_PROTOCOL');
 f.flags.entitlement={...f.flags.entitlement,bundled:true,tier:undefined};await assert.rejects(read(),e=>e.code==='CAPABILITY_PROTOCOL');
});

test('AC05 expiring coverage survives until its real deadline and never grants elapsed or unbounded access',async t=>{
 const f=await fixture(t),read=()=>readEntitlement(f.http,'synthetic',binding.workspaceId,'jadera');
 let clock=Date.now();t.mock.method(Date,'now',()=>clock);
 const deadline=clock+30000;
 f.flags.entitlement={workspace_id:binding.workspaceId,product:'jadera',status:'expiring',tier:'starter',bundled:false,current_period_end:new Date(deadline).toISOString()};
 assert.equal((await read()).status,'expiring');
 assert.equal(entitlementDeadline(await read()),deadline);
 const policy=createSessionPolicy(f.http,{id:'jadera',secret:f.secret},async()=>({...f.context,validUntil:entitlementDeadline(await read())}));
 const identity=createPlatformIdentity(f.verify,'jadera',policy);
 const grant=await authorizeScope(identity,{value:f.jwt()},{workspaceId:binding.workspaceId,productId:binding.productId,action:'execution.work'});
 assert.equal(grant.expiresAtMs,deadline);
 clock=deadline;assert.throws(()=>assertScope(grant,'execution.work'),e=>e.code==='AUTH_EXPIRED');
 await assert.rejects(read(),e=>e.code==='FORBIDDEN');
 clock=deadline+1;await assert.rejects(read(),e=>e.code==='FORBIDDEN');
 clock=deadline-1;assert.equal((await read()).status,'expiring');
 for(const end of [null,undefined,'invalid','2999',123,true]){
  f.flags.entitlement.current_period_end=end;await assert.rejects(read(),e=>e.code==='FORBIDDEN');
 }
 for(const status of ['expired','suspended','canceled','past_due','unknown',null]){
  f.flags.entitlement={...f.flags.entitlement,status,current_period_end:new Date(deadline).toISOString()};
  await assert.rejects(read(),e=>e.code==='FORBIDDEN');
 }
 f.flags.entitlement={...f.flags.entitlement,status:'expiring',current_period_end:new Date(deadline-60000).toISOString(),bundled:true};
 assert.equal((await read()).bundled,true);
 assert.equal(entitlementDeadline(await read()),Infinity);
});

test('AC05 central rejection/unavailability short-circuits current entitlements without fallback',async t=>{
 const f=await fixture(t);let reads=0;
 const policy=createSessionPolicy(f.http,{id:'jadera',secret:f.secret},async()=>{reads++;return f.context;});
 const identity=createPlatformIdentity(f.verify,'jadera',policy),auth=()=>authorizeScope(identity,{value:f.jwt()},{workspaceId:binding.workspaceId,productId:binding.productId,action:'execution.work'});
 await auth();assert.equal(reads,1);
 f.flags.valid=false;await assert.rejects(auth(),e=>e.code==='FORBIDDEN');assert.equal(reads,1);
 f.flags.valid=true;f.flags.sessionStatus=503;await assert.rejects(auth(),e=>e.code==='DEPENDENCY_UNAVAILABLE');assert.equal(reads,1);
 f.flags.sessionStatus=200;f.context.accountActive=false;await assert.rejects(auth(),e=>e.code==='FORBIDDEN');
 f.context.accountActive='true';await assert.rejects(auth(),e=>e.code==='FORBIDDEN');
});
test('AC07/10 audience-bound ticket exchange verifies signed tenant context without service fallback',async t=>{
 const f=await fixture(t),mint=createTokenExchange(f.http,{clientId:'jadera',clientSecret:f.secret,productCode:'jadera'},f.verify);
 const a=await mint('atlas',{mode:'obo',scope:f.scope,subjectToken:f.jwt()});assert.equal(a.claims.aud,'atlas');
 const r=await mint('runos',{mode:'obo',scope:f.scope,subjectToken:f.jwt()});assert.equal(r.claims.aud,'runos');
 await assert.rejects(mint('atlas',{mode:'service',scope:f.scope}));assert.equal(f.counts.tokens,2);
});
test('AC11/15 actual Atlas stream delivers unicode counts and preserves unknown usage',async t=>{
 const f=await fixture(t),call=createAtlas(f.http),progress=[];f.flags.noUsage=true;
 const result=await call({token:'synthetic',tenantId:binding.tenantId,taskId:randomUUID(),requestId:randomUUID(),messages:[{role:'user',content:'synthetic'}],endpointCode:'chat/default',maxTokens:64,tools:[],purpose:'acceptance'},async p=>{progress.push(p);},new AbortController().signal);
 assert.equal(result.usage,null);assert.equal(result.counts.reasoningChars,5);assert(result.message.reasoning.signature);assert.equal(progress.at(-1).textChars,Array.from(result.message.content).length);
});
test('Atlas completes reading a burst while the first progress write is blocked',{timeout:3000},async()=>{
 const frames=Array.from({length:150},()=> 'data: {"type":"text","delta":"字"}\n\n').join('');
 const flush='data: {"type":"done","modelCode":"fixture","finishReason":"stop"}\n\ndata: [DONE]\n\n';
 let release,readEnd;
 const gate=new Promise(resolve=>{release=resolve;}),drained=new Promise(resolve=>{readEnd=resolve;}),updates=[];
 const reply={status:200,headers:{'content-type':'text/event-stream'},body:(async function*(){
  yield Buffer.from(frames);
  readEnd();
  yield Buffer.from(flush);
 })()};
 const call=createAtlas({send:async()=>reply}),requestId=randomUUID();
 const running=call({token:'synthetic',tenantId:binding.tenantId,taskId:randomUUID(),requestId,messages:[],endpointCode:'chat/default',maxTokens:200,purpose:'acceptance'},async p=>{
  updates.push(p);
  if(updates.length===1)await gate;
 },new AbortController().signal);
 await drained;
 assert.equal(updates.length,1);
 release();
 const result=await running;
 assert.equal(result.counts.textChars,150);
 assert.equal(updates.at(-1).textChars,150);
 assert.equal(updates.at(-1).providerRequestId,requestId);
 assert.equal(updates.length,2);
});
test('AC13/14 Atlas incomplete/malformed/invalid UTF8 never yields an accepted result',async t=>{
 const f=await fixture(t),call=createAtlas(f.http),input={token:'synthetic',tenantId:binding.tenantId,taskId:randomUUID(),requestId:randomUUID(),messages:[],endpointCode:'chat/default',maxTokens:64,tools:[],purpose:'acceptance'};
 f.flags.incomplete=true;await assert.rejects(call(input,async()=>{},new AbortController().signal));f.flags.incomplete=false;
 f.flags.malformed=true;await assert.rejects(call(input,async()=>{},new AbortController().signal));
 await assert.rejects(readAtlas({status:200,headers:{'content-type':'text/event-stream'},body:(async function*(){yield Uint8Array.from([0xff]);})()},async()=>{},randomUUID(),new AbortController().signal));
});
test('AC11/13 single-byte chunks and comments follow the official SSE event protocol',async()=>{
 const raw=': heartbeat\n\ndata: {"type":"reasoning","delta":"😀"}\n\ndata: {"type":"text","delta":"ok"}\n\ndata: {"type":"done","modelCode":"fixture","finishReason":"stop"}\n\ndata: [DONE]\n\n';
 const progress=[];const result=await readAtlas({status:200,headers:{'content-type':'text/event-stream'},body:(async function*(){for(const byte of Buffer.from(raw))yield Uint8Array.of(byte);})()},async p=>{progress.push(p);},randomUUID(),new AbortController().signal);
 assert.equal(result.message.content,'ok');assert.equal(progress.length,2);assert.equal(progress[0].reasoningChars,1);
});
test('AC17 actual MCP metadata and formal pre-execution refusal remain distinct from transport errors',async t=>{
 const f=await fixture(t),call=createRunos(f.http),meta={token:'synthetic',taskId:randomUUID(),requestId:randomUUID()};
 const resolved=await call('runos_resolve',{capability_id:'fixture.text',version:'1.0.0'},meta,new AbortController().signal);assert.equal(resolved.structuredContent.version,'1.0.0');
 f.flags.runosError=true;const refusal=await call('runos_invoke',{operation:'inspect'},meta,new AbortController().signal);assert.equal(refusal.status,'not_sent');
});
test('AC19 skill package integrity does not substitute for publisher trust',async()=>{
 const content='synthetic skill',digest=createHash('sha256').update(JSON.stringify({content,resources:[]})).digest('hex');
 const result={content:[{type:'text',text:content}],structuredContent:{_meta:{vxture:{delivery_digest:digest,delivery_digest_format:'skill-package-v1',version_resolved:'1.0.0'}}}};
 await assert.rejects(verifySkill(result,'fixture.skill','1.0.0'),e=>e.code==='CAPABILITY_UNAVAILABLE');
 assert.equal((await verifySkill(result,'fixture.skill','1.0.0',{contract:'synthetic fixture only',verify:async()=>true})).digest,digest);
 result.content[0].text='tampered';await assert.rejects(verifySkill(result,'fixture.skill','1.0.0',{contract:'synthetic',verify:async()=>true}));
});
test('AC18/20 schema contracts reject unknown keywords and extra model-provided fields',()=>{
 assert(conforms({text:'sample'},inputSchema));assert.equal(conforms({text:'sample',url:'outside'},inputSchema),false);
 assert.throws(()=>conforms({},{$ref:'https://outside.invalid/schema'}));
 const forbidden=new URL('https://outside.invalid');forbidden.protocol='http:';
 assert.throws(()=>createHttpPort(forbidden.href));assert.throws(()=>createHttpPort(forbidden.href,{loopbackTest:true}));
 const http=createHttpPort('https://fixed.invalid');assert.throws(()=>http.send('//outside.invalid'));
});

test('AC08 service identity cannot be created from a user ticket or another caller product',async t=>{
 const f=await fixture(t),policy={evaluate:async()=>({...binding,allowedActions:actions,authzRevision:1,expiresAtMs:Date.now()+10000})};
 const service=createServiceIdentity(f.verify,{audience:'vxture',productCode:'jadera',serviceActor:'registered-worker'},policy,{kind:'user',id:'usr_fixture'});
 const authenticate=value=>authorizeScope(service,{value},{workspaceId:binding.workspaceId,productId:binding.productId,action:'execution.work'});
 await assert.rejects(authenticate(f.jwt({},'vxture')));
 await assert.rejects(authenticate(f.jwt({mode:'service',sub:undefined,act:{sub:'other'},tenant_id:binding.tenantId,workspace_id:binding.workspaceId},'vxture')));
 const scope=await authenticate(f.jwt({mode:'service',sub:undefined,act:{sub:'jadera'},scope:'tool:vxture',tenant_id:binding.tenantId,workspace_id:binding.workspaceId},'vxture'));
 assert.equal(scope.actor.id,'registered-worker');assert.equal(scope.requestedBy.id,'usr_fixture');
});

test('AC15 acceptance purpose is local; data-plane traffic is normally metered',async t=>{
 const f=await fixture(t),call=createAtlas(f.http);
 await call({token:'synthetic',tenantId:binding.tenantId,taskId:randomUUID(),requestId:randomUUID(),messages:[],endpointCode:'chat/default',maxTokens:64,tools:[],purpose:'acceptance'},async()=>{},new AbortController().signal);
 assert.equal(f.requests[0].body.usageType,'normal');assert.equal(f.requests[0].body.purpose,undefined);
});

test('AC07/09 protected-vault renewal serializes rotation and never switches OBO to service',async t=>{
 const f=await fixture(t);let value={subject:'usr_fixture',accessToken:f.jwt({exp:0}),refreshToken:'synthetic-refresh',expiresAtMs:0},lock=Promise.resolve();
 const vault={withLock(_ref,work){const next=lock.then(work);lock=next.then(()=>{},()=>{});return next;},async read(){return value;},async replace(_ref,next){value=next;}};
 const renew=createUserRenewal(f.http,{id:'jadera',secret:f.secret},f.verify,vault);
 const [a,b]=await Promise.all([renew('vault:fixture'),renew('vault:fixture')]);assert.equal(a,b);assert.equal(f.counts.tokens,1);
 assert.equal((await f.verify(a,'jadera')).mode,undefined);
 value={subject:'usr_fixture',accessToken:f.jwt({exp:0}),expiresAtMs:0};await assert.rejects(renew('vault:fixture'),e=>e.code==='AUTH_EXPIRED');assert.equal(f.counts.tokens,1);
});


test('J32-13 Office exchange keeps exact customer OBO/client/channel without affecting other audiences',async t=>{
 const f=await fixture(t),actor='usr_'+randomUUID();
 const grant={...f.context,expiresAtMs:Date.now()+60000,allowedActions:['document.view'],actor:{kind:'user',id:actor},mode:'obo'};
 const scope=await authorizeScope({configured:true,async authenticate(){return grant;}},{value:'synthetic'},{workspaceId:binding.workspaceId,productId:binding.productId,action:'document.view'});
 const mint=createTokenExchange(f.http,{clientId:'jadera',clientSecret:f.secret,productCode:'jadera'},f.verify);
 f.flags.tokenClaims={sub:actor,client_id:'jadera',release_channel:'stable',realm:'customer'};
 assert.equal((await mint('office',{mode:'obo',scope,subjectToken:f.jwt({sub:actor})})).claims.aud,'office');
 for(const override of [{scope:'tool:office tool:atlas'},{realm:'operator'},{delegated:true},{userType:'operator'},{client_id:'other'},{release_channel:'unknown'},{mode:'service'},{workspace_id:randomUUID()}]){
  f.flags.tokenClaims={sub:actor,client_id:'jadera',release_channel:'stable',realm:'customer',...override};await assert.rejects(mint('office',{mode:'obo',scope,subjectToken:f.jwt({sub:actor})}),e=>e.code==='SCOPE_MISMATCH');
 }
 await assert.rejects(mint('office',{mode:'service',scope}),e=>e.code==='SCOPE_INVALID');
});
