import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import Redis from 'ioredis';
import OSS from 'ali-oss';
import {cookies} from 'next/headers';
import {createHttpPort,readJson} from '../../../agent-server/dist/platform/http.js';
import {createJwtVerifier} from '../../../agent-server/dist/platform/jwt.js';
import {createPlatformIdentity} from '../../../agent-server/dist/platform/identity.js';
import {createSessionPolicy,readEntitlement} from '../../../agent-server/dist/platform/policy.js';
import {authorizeScope,type Scope} from '../../../agent-server/dist/scope.js';
import {CloudError} from '../../../agent-server/dist/errors.js';
import {createPostgresPersistence} from '../../../agent-server/dist/persistence/postgres.js';
import {createOssStore,createStoreWithClient,type OssOptions} from '../../../agent-server/dist/objects/oss.js';
import {createFileService} from '../../../agent-server/dist/files/service.js';
import {createMigrationHistory} from '../../../agent-server/dist/migration/service.js';
import {createDocumentService} from '../../../agent-server/dist/documents/service.js';
import {createSharedOfficeWorkspace} from '../../../agent-server/dist/documents/shared-office.js';
import {createDocumentResourceGrants} from '../../../agent-server/dist/documents/resource-grant.js';
import {createDocumentEventVerifier} from '../../../agent-server/dist/capabilities/document-events.js';
import {createSharedOfficeClient} from '../../../agent-server/dist/capabilities/documents.js';
import {documentServiceOrigin} from './document-configuration';
import {platformConfiguration} from './platform-configuration';
import {capabilityConfiguration} from './capability-configuration';
import {identityConfiguration} from './identity-configuration';
import {createTokenExchange} from '../../../agent-server/dist/platform/identity.js';
import {createProposalService} from '../../../agent-server/dist/proposals/service.js';
import {createDeliveryWorkflow} from '../../../agent-server/dist/delivery/workflow.js';
import {createWritingReader,createWritingWorkflow,writingPolicy} from '../../../agent-server/dist/writing/workflow.js';
import {createTenderReader,createTenderWorkflow} from '../../../agent-server/dist/tender/workflow.js';
import {createContentWorkflow,contentBudget} from '../../../agent-server/dist/content/workflow.js';
import {createAtlas} from '../../../agent-server/dist/capabilities/atlas.js';
import {createRunos} from '../../../agent-server/dist/capabilities/runos.js';
import {createVault} from './vault';
import {receiveLogout} from './backchannel-logout';
import {businessWritesAllowed} from './release-mode';

const productCode='jadera';
const actions=['project.read','project.write','file.read','file.write','document.view','document.edit','document.convert','document.renew','execution.read','execution.work','execution.control','capability.invoke'];
export const sessionCookie='jadera_cloud_session',stateCookie='jadera_cloud_login';
type Session={accessToken:string;refreshToken?:string;platformSid:string;subject:string;name:string;expires:number;authorityChecked:number};
type AuthState={verifier:string;nonce:string;returnTo:string};
function configured(name:string){const value=process.env[name];if(!value)throw new CloudError('DEPENDENCY_UNAVAILABLE');return value;}
function loopback(value:string){const u=new URL(value);return u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname);}
export function appOrigin(){return configured('JADERA_CLOUD_ORIGIN');}
export function cookieOptions(){return {httpOnly:true,sameSite:'lax' as const,secure:!loopback(appOrigin()),path:'/',maxAge:3600};}
export function sameOrigin(request:Request){if(request.headers.get('origin')!==appOrigin()||request.headers.get('sec-fetch-site')==='cross-site')throw new CloudError('FORBIDDEN');}
export const safeReturn=(raw:string|null)=>raw&&raw.startsWith('/')&&!raw.startsWith('//')&&!raw.includes('\\')&&raw.length<1000?raw:'/projects';
function stateMatches(a:string,b:string){return a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
function createRuntime(){
 const issuer=configured('JADERA_CLOUD_ISSUER'),backchannel=process.env.JADERA_CLOUD_IDENTITY_ORIGIN??issuer;
 const identityConfig=identityConfiguration(process.env),clientId=identityConfig.clientId,clientSecret=configured('JADERA_CLOUD_CLIENT_SECRET'),productId=configured('JADERA_CLOUD_PRODUCT_ID');
 // Only both loopback sides can opt into local protocol fixtures. No debug identity exists.
 const transport={loopbackTest:loopback(backchannel)&&loopback(appOrigin())};
 const identityHttp=createHttpPort(backchannel,transport),platform=platformConfiguration(process.env);
 const platformHttp=createHttpPort(platform.origin,platform);
 const verify=createJwtVerifier(identityHttp,issuer,'/oidc/jwks');
 const redis=new Redis(configured('JADERA_CLOUD_REDIS_URL'),{lazyConnect:true,maxRetriesPerRequest:1,connectTimeout:5000});redis.on('error',()=>{});
 const vault=createVault(redis,Buffer.from(configured('JADERA_CLOUD_SESSION_KEY'),'hex'),identityConfig.vaultNamespace);
 const persistence=createPostgresPersistence({connectionString:configured('JADERA_CLOUD_DATABASE_URL'),readOnly:!businessWritesAllowed()});
 const objectConfig=JSON.parse(configured('JADERA_CLOUD_OBJECT_CONFIG')) as OssOptions&{fixtureOrigin?:string};
 if(objectConfig.fixtureOrigin&&(!loopback(objectConfig.fixtureOrigin)||!loopback(appOrigin())))throw new CloudError('CONTRACT_INVALID');
 const objects=objectConfig.fixtureOrigin?createStoreWithClient(new OSS({region:objectConfig.region,bucket:objectConfig.bucket,endpoint:objectConfig.fixtureOrigin,cname:true,authorizationV4:true,...objectConfig.credentials}),objectConfig.prefix):createOssStore(objectConfig,OSS);
 const files=createFileService(persistence,objects);
 const basic='Basic '+Buffer.from(encodeURIComponent(clientId)+':'+encodeURIComponent(clientSecret)).toString('base64');
 const token=async(form:URLSearchParams)=>{
  const response=await identityHttp.send('/oidc/token',{method:'POST',headers:{authorization:basic,'content-type':'application/x-www-form-urlencoded'},body:form.toString()});
  if(response.status>=500)throw new CloudError('DEPENDENCY_UNAVAILABLE');if(response.status!==200)throw new CloudError('AUTH_EXPIRED');return readJson(response);
 };
 const api={
  vault,files,
  async backchannelLogout(request:Request){await receiveLogout(request,verify,sid=>vault.revokeSessions(sid));},
  async login(returnTo:string){
   const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url'),nonce=randomBytes(32).toString('base64url');
   await vault.put('login',state,{verifier,nonce,returnTo:safeReturn(returnTo)},300);
   const u=new URL('/oidc/authorize',issuer);for(const [k,v] of Object.entries({client_id:clientId,response_type:'code',redirect_uri:appOrigin()+'/auth/callback',scope:'openid profile email',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}))u.searchParams.set(k,v);
   return {state,url:u.href};
  },
  async callback(request:Request){
   const u=new URL(request.url),state=u.searchParams.get('state')??'',browser=(await cookies()).get(stateCookie)?.value??'';
   if(!state||!browser||!stateMatches(state,browser))throw new CloudError('SCOPE_INVALID');
   const saved=await vault.take<AuthState>('login',state);if(!saved||!u.searchParams.get('code'))throw new CloudError('SCOPE_INVALID');
   const tokens=await token(new URLSearchParams({grant_type:'authorization_code',code:u.searchParams.get('code')!,code_verifier:saved.verifier,redirect_uri:appOrigin()+'/auth/callback'}));
   if(typeof tokens.id_token!=='string'||typeof tokens.access_token!=='string')throw new CloudError('SCOPE_INVALID');
   const identity=await verify(tokens.id_token,clientId),access=await verify(tokens.access_token,clientId);
   if(identity.nonce!==saved.nonce||identity.sub!==access.sub||typeof access.sub!=='string'||typeof access.sid!=='string'||!access.sid||access.sid.length>256||(identity.sid!==undefined&&identity.sid!==access.sid))throw new CloudError('SCOPE_INVALID');
   const sid=randomBytes(32).toString('base64url');if(!await vault.putSession(sid,access.sid,{accessToken:tokens.access_token,...(typeof tokens.refresh_token==='string'?{refreshToken:tokens.refresh_token}:{}),platformSid:access.sid,subject:access.sub,name:typeof identity.name==='string'?identity.name:'当前用户',expires:Number(access.exp)*1000,authorityChecked:Date.now()}))throw new CloudError('AUTH_EXPIRED');
   return {sid,returnTo:saved.returnTo};
  },
  async resolve(request:Request){
   const sid=(await cookies()).get(sessionCookie)?.value;if(!sid)throw new CloudError('AUTH_EXPIRED');
   return api.resolveReference(sid,request);
  },
  async resolveReference(sid:string,request:Request=new Request(appOrigin())){
   let session=await vault.read<Session>('session',sid);if(!session||!session.platformSid||await vault.sessionRevoked(session.platformSid))throw new CloudError('AUTH_EXPIRED');
   if(session.expires<Date.now()+30000||session.authorityChecked<Date.now()-30000){
    session=await vault.locked(sid,async()=>{
     const snapshot=await vault.snapshot<Session>('session',sid);if(!snapshot)throw new CloudError('AUTH_EXPIRED');const current=snapshot.value;
     if(current.expires>Date.now()+30000&&current.authorityChecked>Date.now()-30000)return current;
     if(!current.refreshToken)throw new CloudError('AUTH_EXPIRED');
     const next=await token(new URLSearchParams({grant_type:'refresh_token',refresh_token:current.refreshToken}));
     if(typeof next.access_token!=='string'||typeof next.refresh_token!=='string')throw new CloudError('SCOPE_INVALID');
     const claims=await verify(next.access_token,clientId);if(claims.sub!==current.subject||claims.sid!==current.platformSid)throw new CloudError('SCOPE_MISMATCH');
     // A removed RP session must never be recreated by a rotating request.
     const value={...current,accessToken:next.access_token,refreshToken:next.refresh_token,expires:Number(claims.exp)*1000,authorityChecked:Date.now()};if(!await vault.replaceSession(sid,current.platformSid,snapshot.raw,value))throw new CloudError('AUTH_EXPIRED');return value;
    },30000);
   }
   const currentSession=session;
   const claims=await verify(currentSession.accessToken,clientId);
   const policy=createSessionPolicy(identityHttp,{id:clientId,secret:clientSecret},async verified=>{
    const ticket=await token(new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:token-exchange',client_id:clientId,client_secret:clientSecret,audience:'vxture',subject_token:currentSession.accessToken}));
    if(typeof ticket.access_token!=='string')throw new CloudError('SCOPE_INVALID');const bound=await verify(ticket.access_token,'vxture');
    const scopes=typeof bound.scope==='string'?bound.scope.split(' '):[];
    if(bound.sub!==verified.sub||bound.mode!=='obo'||(bound.act as {sub?:string})?.sub!==productCode||bound.workspace_id!==verified.active_workspace||(bound.org_id??null)!==(verified.active_org??null)||!scopes.includes('tool:vxture')||scopes.some(s=>s.startsWith('mgmt:')))throw new CloudError('SCOPE_MISMATCH');
    await readEntitlement(platformHttp,ticket.access_token,String(bound.workspace_id),productCode);
    const roles=Array.isArray(verified.roles)?verified.roles:[],member=roles.some(r=>['workspace:owner','workspace:manager','workspace:member','workspace:readonly'].includes(String(r)));
    const allowed=roles.includes('workspace:readonly')&&!roles.some(r=>['workspace:owner','workspace:manager','workspace:member'].includes(String(r)))?['project.read','file.read','document.view']:actions;
    return {tenantId:String(bound.tenant_id),workspaceId:String(bound.workspace_id),productId,orgId:typeof bound.org_id==='string'?bound.org_id:null,memberActive:member,accountActive:verified.account_status==='active',authzRevision:1,actions:roles.some(r=>['workspace:owner','workspace:manager'].includes(String(r)))?[...allowed,'document.approve']:allowed,validUntil:Math.min(Date.now()+30000,Number(bound.exp)*1000)};
   });
   const identity=createPlatformIdentity(verify,clientId,policy);
   const getScope=async()=>{if(await vault.sessionRevoked(currentSession.platformSid))throw new CloudError('AUTH_EXPIRED');return authorizeScope(identity,{value:currentSession.accessToken},{workspaceId:String(claims.active_workspace),productId,action:'project.read'});};
   const scope=await getScope();
   const directory=async(s:Scope)=>{if(s.actor.id!==currentSession.subject)throw new CloudError('SCOPE_MISMATCH');return [{id:s.actor.id,name:currentSession.name,active:true}];};
   return {scope,getScope,files,credentialRef:sid,capabilityToken:async(audience:'atlas'|'runos')=>{
    const exchange=createTokenExchange(identityHttp,{clientId,clientSecret,productCode},verify);
    return (await exchange(audience,{mode:'obo',scope:await getScope(),subjectToken:currentSession.accessToken})).value;
   },officeToken:async()=>{
    const exchange=createTokenExchange(identityHttp,{clientId,clientSecret,productCode},verify);
    return (await exchange('office',{mode:'obo',scope,subjectToken:currentSession.accessToken})).value;
   },history:createMigrationHistory(persistence,files),documents:createDocumentService(persistence,files),service:createProposalService(persistence,files,directory),profile:{id:scope.actor.id,name:currentSession.name,workspaceId:scope.workspaceId},request};
  },
 };
 const officeOrigin=documentServiceOrigin(process.env);
 const fetchBase=process.env.JADERA_CLOUD_OFFICE_FETCH_BASE??appOrigin(),fetchUrl=new URL(fetchBase);
 if(fetchUrl.username||fetchUrl.password||fetchUrl.search||fetchUrl.hash||!['/','/r32-acceptance'].includes(fetchUrl.pathname)||fetchUrl.protocol!=='https:'&&!loopback(fetchBase))throw new CloudError('CONTRACT_INVALID');
 const sharedClient=officeOrigin?createSharedOfficeClient(platformHttp,createHttpPort(officeOrigin,{loopbackTest:loopback(officeOrigin)&&loopback(appOrigin())}),{documentOrigin:officeOrigin,...(loopback(officeOrigin)&&loopback(appOrigin())?{engineOrigin:officeOrigin}:{})}):null;
 const office=sharedClient&&officeOrigin?createSharedOfficeWorkspace({persistence,files,origin:fetchBase.replace(/\/$/,''),channel:'stable',office:sharedClient,grants:createDocumentResourceGrants(configured('JADERA_CLOUD_SESSION_KEY')),events:createDocumentEventVerifier({issuer:officeOrigin,product:productCode,publicKeys:sharedClient.publicKeys}),authority:async ref=>{const resolved=await api.resolveReference(ref);return {scope:resolved.scope,token:resolved.officeToken};}}):null;
 const tenderWakeKey=identityConfig.vaultNamespace+'tender-wake';
 const workflowOptions=async(reference:string,writing=false)=>{
  const atlasConfig=capabilityConfiguration('atlas',process.env),runosConfig=capabilityConfiguration('runos',process.env);
  const atlas=createAtlas(createHttpPort(atlasConfig.origin,atlasConfig)),runos=createRunos(createHttpPort(runosConfig.origin,runosConfig));
  const protectedPolicy=JSON.parse(configured('JADERA_CLOUD_AI_COST_POLICY')) as {writingBudget?:unknown};const budget=writing?writingPolicy(protectedPolicy.writingBudget):undefined;
  return {persistence,files,...(budget?{budget}:{}),getScope:async()=> (await api.resolveReference(reference)).scope,
   services:{atlas,runos,token:async(audience:'atlas'|'runos')=>(await api.resolveReference(reference)).capabilityToken(audience)},
   endpointCode:configured('JADERA_CLOUD_AI_ENDPOINT'),providerVersion:configured('JADERA_CLOUD_AI_POLICY_REVISION'),purpose:'business' as const,
   authorizeCost:async()=>{
    const p=JSON.parse(configured('JADERA_CLOUD_AI_COST_POLICY')) as {revision:string;validUntil:string;inputPerMillion:number;outputPerMillion:number;maxTotalCny:number};
    const bound=((budget?budget.input+budget.calls*1024:65536)*p.inputPerMillion+(budget?budget.output:8192)*p.outputPerMillion)/1000000;
    if(p.revision!==configured('JADERA_CLOUD_AI_POLICY_REVISION')||![p.inputPerMillion,p.outputPerMillion,p.maxTotalCny].every(n=>Number.isFinite(n)&&n>=0)||!Number.isFinite(bound)||bound>p.maxTotalCny||!Number.isFinite(Date.parse(p.validUntil))||Date.parse(p.validUntil)<=Date.now())throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
   }};
 };
 const tender=async(reference:string)=>createTenderWorkflow(await workflowOptions(reference));
 const writing=async(reference:string)=>createWritingWorkflow(await workflowOptions(reference,true));
 const delivery=async(reference:string)=>createDeliveryWorkflow({persistence,files,getScope:async()=> (await api.resolveReference(reference)).scope});
 const content=async(reference:string)=>{
  const base=await workflowOptions(reference,true),policy=JSON.parse(configured('JADERA_CLOUD_AI_COST_POLICY')) as {contentBudget?:unknown;inputPerMillion:number;outputPerMillion:number;maxTotalCny:number;runosMaxUnitCny?:number};
  const budget=contentBudget(policy.contentBudget);
  return createContentWorkflow({...base,budget,...(base.budget?{writingBudget:base.budget}:{}),authorizeCost:async()=>{
   await base.authorizeCost();const p=JSON.parse(configured('JADERA_CLOUD_AI_COST_POLICY')) as typeof policy;
   if(budget.providers.runos>0&&(!Number.isFinite(p.runosMaxUnitCny)||Number(p.runosMaxUnitCny)<0))throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
   const upper=((budget.input+budget.calls*1024)*p.inputPerMillion+budget.output*p.outputPerMillion)/1000000+budget.providers.runos*Number(p.runosMaxUnitCny??0);
   if(!Number.isFinite(upper)||upper>p.maxTotalCny)throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
  }});
 };
 const contentWakeKey=identityConfig.vaultNamespace+'content-wake';
 const contentEnabled=()=>{try{const policy=JSON.parse(process.env.JADERA_CLOUD_AI_COST_POLICY??'{}') as {contentBudget?:unknown};contentBudget(policy.contentBudget);return !!process.env.JADERA_CLOUD_ATLAS_ORIGIN&&!!process.env.JADERA_CLOUD_RUNOS_ORIGIN;}catch{return false;}};
 const wakeContent=async(reference:string)=>{const key=createHash('sha256').update(reference).digest('hex');await vault.put('content-wake',key,{reference},9*3600);await redis.sadd(contentWakeKey,key);};
 const wakeTender=async(reference:string)=>{const key=createHash('sha256').update(reference).digest('hex');await vault.put('tender-wake',key,{reference},9*3600);await redis.sadd(tenderWakeKey,key);};
 const deliveryWakeKey=identityConfig.vaultNamespace+'delivery-wake';
 const wakeDelivery=async(reference:string)=>{const key=createHash('sha256').update(reference).digest('hex');await vault.put('delivery-wake',key,{reference},9*3600);await redis.sadd(deliveryWakeKey,key);};
 return {...api,tender,writing,delivery,content,contentEnabled,wakeContent,wakeDelivery,wakeTender,
  tenderReader:createTenderReader(persistence),writingReader:createWritingReader(persistence,files),
 async contentWork(owner:string,cursor='0',signal?:AbortSignal){const [next,keys]=await redis.sscan(contentWakeKey,cursor,'COUNT',16);let processed=0;
  for(const key of keys){if(signal?.aborted)break;const snapshot=await vault.inspect<{reference:string}>('content-wake',key);
   try{if(!snapshot.value){await vault.discard('content-wake',key,snapshot.raw,contentWakeKey,key);continue;}const w=await content(snapshot.value.reference),worked=await w.tick(owner,signal),pending=await w.pending();processed++;if(!worked&&!pending)await vault.discard('content-wake',key,snapshot.raw,contentWakeKey,key);}
   catch(e){if(e instanceof CloudError&&['AUTH_EXPIRED','FORBIDDEN','SCOPE_INVALID','SCOPE_MISMATCH'].includes(e.code))await vault.discard('content-wake',key,snapshot.raw,contentWakeKey,key);else throw e;}
  }return {cursor:next,processed};
 },
 async deliveryWork(owner:string,cursor='0',signal?:AbortSignal){const [next,keys]=await redis.sscan(deliveryWakeKey,cursor,'COUNT',16);let processed=0;for(const key of keys){if(signal?.aborted)break;const snapshot=await vault.inspect<{reference:string}>('delivery-wake',key);try{const saved=snapshot.value;if(!saved){await vault.discard('delivery-wake',key,snapshot.raw,deliveryWakeKey,key);continue;}const worker=await delivery(saved.reference),worked=await worker.tick(owner,signal),pending=await worker.pending();processed++;if(!worked&&!pending)await vault.discard('delivery-wake',key,snapshot.raw,deliveryWakeKey,key);}catch(e){if(e instanceof CloudError&&['AUTH_EXPIRED','FORBIDDEN','SCOPE_INVALID','SCOPE_MISMATCH'].includes(e.code))await vault.discard('delivery-wake',key,snapshot.raw,deliveryWakeKey,key);else throw e;}}return {cursor:next,processed};},
 async tenderWork(owner:string,cursor='0',signal?:AbortSignal){
  const [next,keys]=await redis.sscan(tenderWakeKey,cursor,'COUNT',16);let processed=0;
  for(const key of keys){if(signal?.aborted)break;const snapshot=await vault.inspect<{reference:string}>('tender-wake',key);
   try{const saved=snapshot.value;if(!saved){await vault.discard('tender-wake',key,snapshot.raw,tenderWakeKey,key);continue;}const workers=[await tender(saved.reference),await writing(saved.reference)];let worked=false,pending=false;for(const worker of workers){worked=await worker.tick(owner,signal)||worked;pending=await worker.pending()||pending;}processed++;if(!worked&&!pending){await vault.discard('tender-wake',key,snapshot.raw,tenderWakeKey,key);}}
   catch(error){if(error instanceof CloudError&&['AUTH_EXPIRED','FORBIDDEN','SCOPE_INVALID','SCOPE_MISMATCH'].includes(error.code)){await vault.discard('tender-wake',key,snapshot.raw,tenderWakeKey,key);}else throw error;}
  }return {cursor:next,processed};
 },office,
 // Shared documents pushes signed saves directly; no browser-family poll queue.
 async officeWork(_owner:string,_cursor='0'){return {cursor:'0',processed:0};}
 };
}
type Runtime=ReturnType<typeof createRuntime>;
// Next instrumentation can load a separate server bundle. Sharing closures on
// globalThis would cross that bundle's Scope/Error class identity boundary.
// Redis already provides the cross-bundle/process credential family lock/CAS.
let state:Runtime|undefined;
export function runtime():Runtime{state??=createRuntime();return state;}
