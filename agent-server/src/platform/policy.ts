import type { IdentityGrant } from "../scope.js";
import { CloudError } from "../errors.js";
import { object,readJson,type HttpPort } from "./http.js";
import type { TrustedPolicy } from "./identity.js";

export interface EntitledContext {readonly tenantId:string;readonly workspaceId:string;readonly productId:string;readonly orgId?:string|null;readonly memberActive:boolean;readonly accountActive:boolean;readonly authzRevision:number;readonly actions:readonly string[];readonly validUntil:number}
/** Official session-status protocol; membership/entitlement reader must itself be a trusted current source. */
export function createSessionPolicy(http:HttpPort,client:{id:string;secret:string},readCurrent:(claims:Readonly<Record<string,unknown>>)=>Promise<EntitledContext>):TrustedPolicy{
  return {async evaluate(claims){
    if(typeof claims.sid!=="string")throw new CloudError("SCOPE_INVALID");
    const response=await http.send("/oidc/session/status",{method:"POST",headers:{authorization:"Basic "+Buffer.from(encodeURIComponent(client.id)+":"+encodeURIComponent(client.secret)).toString("base64"),"content-type":"application/json"},body:JSON.stringify({sid:claims.sid,active:false})});
    if(response.status!==200)throw new CloudError("DEPENDENCY_UNAVAILABLE","identity");
    const current=await readJson(response);
    // Platform Redis/session-status contract uses Unix seconds, JWT does too.
    const rawCheck=current.next_check_at;
    const check=Number(rawCheck)*1000;
    if(current.valid===false)throw new CloudError("FORBIDDEN");
    if(current.valid!==true||!Number.isSafeInteger(rawCheck)||!Number.isSafeInteger(check)||check<=Date.now())throw new CloudError("CAPABILITY_PROTOCOL");
    const context=await readCurrent(claims);
    if(context.memberActive!==true||context.accountActive!==true||!Number.isSafeInteger(context.validUntil)||context.validUntil<=Date.now()
      ||claims.active_workspace!==context.workspaceId||(claims.active_org??null)!==(context.orgId??null))throw new CloudError("FORBIDDEN");
    const {memberActive:_member,accountActive:_account,validUntil,actions,...binding}=context;
    const result:Omit<IdentityGrant,"actor"|"mode">={...binding,allowedActions:[...actions],expiresAtMs:Math.min(Number(claims.exp)*1000,check,validUntil)};
    return result;
  }};
}
/** Natural access deadline from current C2 facts; independent bundled coverage
 * remains valid even when the representative primary subscription has elapsed. */
export function entitlementDeadline(body:Readonly<Record<string,unknown>>):number{
  if(body.status==="active"||body.status==="trialing"||body.bundled===true)return Infinity;
  const periodEnd=typeof body.current_period_end==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(body.current_period_end)?Date.parse(body.current_period_end):NaN;
  if(body.status==="expiring"&&Number.isFinite(periodEnd)&&periodEnd>Date.now())return periodEnd;
  throw new CloudError("FORBIDDEN");
}
/** Current C2 envelope. Product/workspace are bound to a verified ticket by the caller. */
export async function readEntitlement(http:HttpPort,token:string,workspaceId:string,productCode:string):Promise<Readonly<Record<string,unknown>>>{
  const response=await http.send("/platform/entitlements?workspace_id="+encodeURIComponent(workspaceId)+"&product="+encodeURIComponent(productCode),{headers:{authorization:"Bearer "+token,accept:"application/json"}});
  if(response.status!==200)throw new CloudError("FORBIDDEN");
  const body=await readJson(response);
  if(body.workspace_id!==workspaceId||body.product!==productCode)throw new CloudError("SCOPE_MISMATCH");
  if(typeof body.bundled!=="boolean"||(body.tier!==null&&(typeof body.tier!=="string"||!body.tier))
    ||(body.status!==null&&typeof body.status!=="string"))throw new CloudError("CAPABILITY_PROTOCOL");
  entitlementDeadline(body);
  return Object.freeze(object(body));
}
