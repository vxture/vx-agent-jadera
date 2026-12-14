import { CloudError } from "../errors.js";
import { authorizeScope,assertScope,type IdentityPort,type IdentityGrant,type Credential,type Scope } from "../scope.js";
import { isDatabaseUuid } from "../persistence/postgres.js";
import { object,readJson,type HttpPort } from "./http.js";

export interface TrustedPolicy {
  evaluate(claims:Readonly<Record<string,unknown>>):Promise<Omit<IdentityGrant,"actor"|"mode">>;
}
/** Session/member/entitlement policy is mandatory; a valid JWT alone cannot create a Scope. */
export function createPlatformIdentity(verify:(token:string,audience:string)=>Promise<Record<string,unknown>>,audience:string,policy:TrustedPolicy):IdentityPort{
  return Object.freeze({configured:true,async authenticate(credential:Credential){
    const claims=await verify(credential.value,audience);
    if(typeof claims.sub!=="string"||!claims.sub||claims.mode!==undefined||claims.act!==undefined)throw new CloudError("SCOPE_INVALID");
    const grant=await policy.evaluate(Object.freeze({...claims}));
    if(![grant.tenantId,grant.workspaceId,grant.productId].every(isDatabaseUuid)
      ||grant.expiresAtMs>Number(claims.exp)*1000||grant.expiresAtMs<=Date.now())throw new CloudError("SCOPE_INVALID");
    return {...grant,actor:{kind:"user" as const,id:claims.sub},mode:"obo" as const};
  }});
}
export interface TokenBinding { readonly mode:"obo"|"service";readonly scope:Scope;readonly subjectToken?:string }
export function createServiceIdentity(verify:(token:string,audience:string)=>Promise<Record<string,unknown>>,config:{audience:string;productCode:string;serviceActor:string},policy:TrustedPolicy,requestedBy:IdentityGrant["actor"]):IdentityPort{
  return Object.freeze({configured:true,async authenticate(credential:Credential){
    const claims=await verify(credential.value,config.audience),act=object(claims.act);
    const scopes=typeof claims.scope==="string"?claims.scope.split(/\s+/):[];
    if(claims.mode!=="service"||claims.sub!==undefined||act.sub!==config.productCode||!scopes.includes("tool:"+config.audience)||scopes.some(s=>s.startsWith("mgmt:")))throw new CloudError("SCOPE_INVALID");
    const grant=await policy.evaluate(Object.freeze({...claims}));
    if(grant.tenantId!==claims.tenant_id||grant.workspaceId!==claims.workspace_id||grant.expiresAtMs>Number(claims.exp)*1000)throw new CloudError("SCOPE_MISMATCH");
    return {...grant,actor:{kind:"service" as const,id:config.serviceActor},mode:"service" as const,requestedBy};
  }});
}
export interface AccessTicket { readonly value:string;readonly claims:Readonly<Record<string,unknown>> }
export interface UserCredential {readonly subject:string;readonly accessToken:string;readonly refreshToken?:string;readonly expiresAtMs:number}
export interface CredentialVault {
  /** The protected vault serializes this reference across all Worker processes. */
  withLock<T>(reference:string,work:()=>Promise<T>):Promise<T>;
  read(reference:string):Promise<UserCredential>;
  replace(reference:string,value:UserCredential):Promise<void>;
}
export function createUserRenewal(http:HttpPort,client:{id:string;secret:string},verify:(token:string,audience:string)=>Promise<Record<string,unknown>>,vault:CredentialVault){
  return async(reference:string):Promise<string>=>{
    if(!/^vault:[A-Za-z0-9/_-]{1,128}$/.test(reference))throw new CloudError("CONTRACT_INVALID");
    return vault.withLock(reference,async()=>{
      const current=await vault.read(reference);
      if(current.expiresAtMs>Date.now()+30000){const claims=await verify(current.accessToken,client.id);if(claims.sub!==current.subject)throw new CloudError("SCOPE_MISMATCH");return current.accessToken;}
      if(!current.refreshToken)throw new CloudError("AUTH_EXPIRED");
      const response=await http.send("/oidc/token",{method:"POST",headers:{authorization:"Basic "+Buffer.from(encodeURIComponent(client.id)+":"+encodeURIComponent(client.secret)).toString("base64"),"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"refresh_token",refresh_token:current.refreshToken}).toString()});
      if(response.status!==200)throw new CloudError("AUTH_EXPIRED");
      const body=await readJson(response);
      if(typeof body.access_token!=="string"||typeof body.refresh_token!=="string")throw new CloudError("SCOPE_INVALID");
      const claims=await verify(body.access_token,client.id);
      if(claims.mode!==undefined||claims.sub!==current.subject)throw new CloudError("SCOPE_INVALID");
      await vault.replace(reference,{subject:current.subject,accessToken:body.access_token,refreshToken:body.refresh_token,expiresAtMs:Number(claims.exp)*1000});
      return body.access_token;
    });
  };
}
/** No cache: each mint re-evaluates coverage; no 401 retry or OBO-to-service fallback. */
export function createTokenExchange(http:HttpPort,config:{clientId:string;clientSecret:string;productCode:string},verify:(token:string,audience:string)=>Promise<Record<string,unknown>>){
  return async(audience:"atlas"|"runos"|"vxture"|"office",binding:TokenBinding,signal?:AbortSignal):Promise<AccessTicket>=>{
    if(!['atlas','runos','vxture','office'].includes(audience))throw new CloudError('CONTRACT_INVALID');
    const {scope}=binding;
    assertScope(scope,audience==='office'?'document.view':"capability.invoke");
    if(audience==='office'&&(binding.mode!=='obo'||scope.actor.kind!=='user'||!isDatabaseUuid(scope.actor.id.slice(4))||!scope.actor.id.startsWith('usr_')))throw new CloudError('SCOPE_INVALID');
    if(binding.mode!==scope.mode||(binding.mode==="obo"&&!binding.subjectToken)||(binding.mode==="service"&&binding.subjectToken))throw new CloudError("SCOPE_INVALID");
    const form=new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:token-exchange",client_id:config.clientId,audience});
    if(binding.mode==="obo")form.set("subject_token",binding.subjectToken!);
    else {form.set("workspace_id",scope.workspaceId);if(scope.orgId){form.set("org_id",scope.orgId);}}
    const response=await http.send("/oidc/token",{method:"POST",headers:{authorization:'Basic '+Buffer.from(encodeURIComponent(config.clientId)+':'+encodeURIComponent(config.clientSecret)).toString('base64'),"content-type":"application/x-www-form-urlencoded",accept:"application/json"},body:form.toString(),...(signal?{signal}:{})});
    if(response.status!==200)throw new CloudError("AUTH_EXPIRED");
    const body=await readJson(response);
    if(typeof body.access_token!=="string")throw new CloudError("SCOPE_INVALID");
    const claims=await verify(body.access_token,audience),act=object(claims.act);
    const scopes=typeof claims.scope==="string"?claims.scope.split(/\s+/):[];
    if(audience==='office'&&(claims.aud!=='office'||claims.scope!=='tool:office'||claims.client_id!==config.clientId||!['stable','beta','canary'].includes(String(claims.release_channel))||claims.realm!==undefined&&claims.realm!=='customer'||claims.userType==='operator'||claims.delegated!==undefined&&claims.delegated!==false))throw new CloudError('SCOPE_MISMATCH');
    if(act.sub!==config.productCode||claims.mode!==binding.mode||claims.tenant_id!==scope.tenantId||claims.workspace_id!==scope.workspaceId
      ||(claims.org_id??null)!==(scope.orgId??null)||!scopes.includes("tool:"+audience)||scopes.some(s=>s.startsWith("mgmt:"))
      ||(binding.mode==="obo"?claims.sub!==scope.actor.id:claims.sub!==undefined))throw new CloudError("SCOPE_MISMATCH");
    return {value:body.access_token,claims:Object.freeze({...claims})};
  };
}
export async function freshScope(identity:IdentityPort,credential:Credential,scope:Scope):Promise<Scope>{
  const next=await authorizeScope(identity,credential,{workspaceId:scope.workspaceId,productId:scope.productId,action:"execution.work"});
  if(next.tenantId!==scope.tenantId||next.actor.id!==scope.actor.id||next.actor.kind!==scope.actor.kind||next.mode!==scope.mode)throw new CloudError("SCOPE_MISMATCH");
  return next;
}
