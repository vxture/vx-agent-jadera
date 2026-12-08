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
import {createProposalService} from '../../../agent-server/dist/proposals/service.js';
import {createVault} from './vault';

const productCode='bidproposal';
const actions=['project.read','project.write','file.read','file.write'];
export const sessionCookie='jadera_cloud_session',stateCookie='jadera_cloud_login';
type Session={accessToken:string;refreshToken?:string;subject:string;name:string;expires:number;authorityChecked:number};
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
 const clientId=process.env.JADERA_CLOUD_CLIENT_ID??'bidproposal',clientSecret=configured('JADERA_CLOUD_CLIENT_SECRET'),productId=configured('JADERA_CLOUD_PRODUCT_ID');
 // Only both loopback sides can opt into local protocol fixtures. No debug identity exists.
 const transport={loopbackTest:loopback(backchannel)&&loopback(appOrigin())};
 const identityHttp=createHttpPort(backchannel,transport),platformOrigin=configured('JADERA_CLOUD_PLATFORM_ORIGIN');
 const platformHttp=createHttpPort(platformOrigin,{loopbackTest:loopback(platformOrigin)&&loopback(appOrigin())});
 const verify=createJwtVerifier(identityHttp,issuer,'/oidc/jwks');
 const redis=new Redis(configured('JADERA_CLOUD_REDIS_URL'),{lazyConnect:true,maxRetriesPerRequest:1,connectTimeout:5000});redis.on('error',()=>{});
 const vault=createVault(redis,Buffer.from(configured('JADERA_CLOUD_SESSION_KEY'),'hex'),'jadera:cloud:');
 const persistence=createPostgresPersistence({connectionString:configured('JADERA_CLOUD_DATABASE_URL')});
 const objectConfig=JSON.parse(configured('JADERA_CLOUD_OBJECT_CONFIG')) as OssOptions&{fixtureOrigin?:string};
 if(objectConfig.fixtureOrigin&&(!loopback(objectConfig.fixtureOrigin)||!loopback(appOrigin())))throw new CloudError('CONTRACT_INVALID');
 const objects=objectConfig.fixtureOrigin?createStoreWithClient(new OSS({region:objectConfig.region,bucket:objectConfig.bucket,endpoint:objectConfig.fixtureOrigin,cname:true,authorizationV4:true,...objectConfig.credentials}),objectConfig.prefix):createOssStore(objectConfig);
 const files=createFileService(persistence,objects);
 const basic='Basic '+Buffer.from(encodeURIComponent(clientId)+':'+encodeURIComponent(clientSecret)).toString('base64');
 const token=async(form:URLSearchParams)=>{
  const response=await identityHttp.send('/oidc/token',{method:'POST',headers:{authorization:basic,'content-type':'application/x-www-form-urlencoded'},body:form.toString()});
  if(response.status>=500)throw new CloudError('DEPENDENCY_UNAVAILABLE');if(response.status!==200)throw new CloudError('AUTH_EXPIRED');return readJson(response);
 };
 return {
  vault,files,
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
   if(identity.nonce!==saved.nonce||identity.sub!==access.sub||typeof access.sub!=='string')throw new CloudError('SCOPE_INVALID');
   const sid=randomBytes(32).toString('base64url');await vault.put('session',sid,{accessToken:tokens.access_token,...(typeof tokens.refresh_token==='string'?{refreshToken:tokens.refresh_token}:{}),subject:access.sub,name:typeof identity.name==='string'?identity.name:'当前用户',expires:Number(access.exp)*1000,authorityChecked:Date.now()},3600);
   return {sid,returnTo:saved.returnTo};
  },
  async resolve(request:Request){
   const sid=(await cookies()).get(sessionCookie)?.value;if(!sid)throw new CloudError('AUTH_EXPIRED');
   let session=await vault.read<Session>('session',sid);if(!session)throw new CloudError('AUTH_EXPIRED');
   if(session.expires<Date.now()+30000||session.authorityChecked<Date.now()-30000){
    session=await vault.locked(sid,async()=>{
     const snapshot=await vault.snapshot<Session>('session',sid);if(!snapshot)throw new CloudError('AUTH_EXPIRED');const current=snapshot.value;
     if(current.expires>Date.now()+30000&&current.authorityChecked>Date.now()-30000)return current;
     if(!current.refreshToken)throw new CloudError('AUTH_EXPIRED');
     const next=await token(new URLSearchParams({grant_type:'refresh_token',refresh_token:current.refreshToken}));
     if(typeof next.access_token!=='string'||typeof next.refresh_token!=='string')throw new CloudError('SCOPE_INVALID');
     const claims=await verify(next.access_token,clientId);if(claims.sub!==current.subject)throw new CloudError('SCOPE_MISMATCH');
     // A removed RP session must never be recreated by a rotating request.
     const value={...current,accessToken:next.access_token,refreshToken:next.refresh_token,expires:Number(claims.exp)*1000,authorityChecked:Date.now()};if(!await vault.replace('session',sid,snapshot.raw,value,3600))throw new CloudError('AUTH_EXPIRED');return value;
    });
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
    const allowed=roles.includes('workspace:readonly')&&!roles.some(r=>['workspace:owner','workspace:manager','workspace:member'].includes(String(r)))?['project.read','file.read']:actions;
    return {tenantId:String(bound.tenant_id),workspaceId:String(bound.workspace_id),productId,orgId:typeof bound.org_id==='string'?bound.org_id:null,memberActive:member,accountActive:verified.account_status==='active',authzRevision:1,actions:allowed,validUntil:Math.min(Date.now()+30000,Number(bound.exp)*1000)};
   });
   const identity=createPlatformIdentity(verify,clientId,policy);
   const getScope=()=>authorizeScope(identity,{value:currentSession.accessToken},{workspaceId:String(claims.active_workspace),productId,action:'project.read'});
   const scope=await getScope();
   const directory=async(s:Scope)=>{if(s.actor.id!==currentSession.subject)throw new CloudError('SCOPE_MISMATCH');return [{id:s.actor.id,name:currentSession.name,active:true}];};
   return {scope,getScope,files,service:createProposalService(persistence,files,directory),profile:{id:scope.actor.id,name:currentSession.name,workspaceId:scope.workspaceId},request};
  },
 };
}
type Runtime=ReturnType<typeof createRuntime>;
const state=globalThis as typeof globalThis&{jaderaCloudRuntime?:Runtime};
export function runtime():Runtime{if(!state.jaderaCloudRuntime)state.jaderaCloudRuntime=createRuntime();return state.jaderaCloudRuntime;}
