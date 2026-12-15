import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto';
import {CloudError} from '../errors.js';
import {assertScope,authorizeScope,type Scope} from '../scope.js';
import {isIdentifier} from '../contracts.js';
import {isDatabaseUuid} from '../persistence/postgres.js';
import {data} from '../execution/contracts.js';
import type {FileContext} from './service.js';

export interface DocumentResourceGrant {readonly schemaVersion:1;readonly purpose:'documents.session';readonly sessionId:string;readonly tenantId:string;readonly workspaceId:string;readonly productId:string;readonly orgId:string|null;readonly userId:string;readonly authzRevision:number;readonly fileId:string;readonly hash:string;readonly acl:string;readonly context:Readonly<FileContext>;readonly mode:'view'|'edit';readonly channel:'stable'|'beta'|'canary';readonly issuedAt:number;readonly expiresAt:number}
const validContext=(c:ReturnType<typeof data>,mode:unknown)=>Object.keys(c).every(k=>['projectId','versionId','draftKey','historyItemId'].includes(k))&&[c.projectId,c.draftKey,c.historyItemId].filter(Boolean).length===1&&(c.projectId===undefined||isDatabaseUuid(c.projectId))&&(c.historyItemId===undefined||isDatabaseUuid(c.historyItemId)&&mode==='view')&&(c.versionId===undefined||!!c.projectId&&isDatabaseUuid(c.versionId))&&(c.draftKey===undefined||typeof c.draftKey==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(c.draftKey))&&(mode!=='edit'||!!c.projectId);
const MAX=9*3600000,fields=['schemaVersion','purpose','sessionId','tenantId','workspaceId','productId','orgId','userId','authzRevision','fileId','hash','acl','context','mode','channel','issuedAt','expiresAt'],hex=/^[a-f0-9]{64}$/;

/** A product-issued resource capability, independent of a browser login family. */
export function createDocumentResourceGrants(masterKey:string,options:{now?:()=>number;lifetimeMs?:number}={}){
 if(!/^[a-f0-9]{64}$/i.test(masterKey))throw new CloudError('CONTRACT_INVALID');const now=options.now??Date.now,lifetime=options.lifetimeMs??MAX,issued=new WeakSet<object>();
 if(!Number.isSafeInteger(lifetime)||lifetime<100||lifetime>MAX)throw new CloudError('CONTRACT_INVALID');
 const key=(purpose:string)=>createHmac('sha256',Buffer.from(masterKey,'hex')).update('jadera-documents-v1:'+purpose).digest();
 const encrypt=(purpose:string,value:unknown)=>{const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(purpose),nonce);cipher.setAAD(Buffer.from(purpose));const bytes=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);return Buffer.concat([nonce,cipher.getAuthTag(),bytes]).toString('base64url');};
 const decrypt=(purpose:string,value:string)=>{try{if(!/^[A-Za-z0-9_-]+$/.test(value)||value.length>65536)throw Error();const bytes=Buffer.from(value,'base64url');if(bytes.length<29||bytes.toString('base64url')!==value)throw Error();const decipher=createDecipheriv('aes-256-gcm',key(purpose),bytes.subarray(0,12));decipher.setAAD(Buffer.from(purpose));decipher.setAuthTag(bytes.subarray(12,28));return data(JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8')));}catch{throw new CloudError('FORBIDDEN');}};
 const validate=(value:ReturnType<typeof data>):DocumentResourceGrant=>{
  const c=data(value.context);if(Object.keys(value).length!==fields.length||Object.keys(value).some(k=>!fields.includes(k))||value.schemaVersion!==1||value.purpose!=='documents.session'||![value.sessionId,value.tenantId,value.workspaceId,value.productId,value.fileId].every(isDatabaseUuid)||value.orgId!==null&&!isDatabaseUuid(value.orgId)||typeof value.userId!=='string'||!isIdentifier(value.userId)||!Number.isSafeInteger(value.authzRevision)||Number(value.authzRevision)<0||typeof value.hash!=='string'||!hex.test(value.hash)||typeof value.acl!=='string'||!hex.test(value.acl)||!['view','edit'].includes(String(value.mode))||!['stable','beta','canary'].includes(String(value.channel))||!Number.isSafeInteger(value.issuedAt)||!Number.isSafeInteger(value.expiresAt)||Number(value.issuedAt)>now()+5000||Number(value.expiresAt)-Number(value.issuedAt)>MAX||Number(value.expiresAt)<=Number(value.issuedAt)||!validContext(c,value.mode))throw new CloudError('FORBIDDEN');
  if(Number(value.expiresAt)<=now())throw new CloudError('AUTH_EXPIRED');const grant=Object.freeze({...value,context:Object.freeze({...c})}) as unknown as DocumentResourceGrant;issued.add(grant);return grant;
 };
 return Object.freeze({
  issue(scope:Scope,input:{sessionId:string;fileId:string;hash:string;acl:string;context:FileContext;mode:'view'|'edit';channel:'stable'|'beta'|'canary'}){
   assertScope(scope,input.mode==='edit'?'document.edit':'document.view');if(scope.mode!=='obo'||scope.actor.kind!=='user')throw new CloudError('FORBIDDEN');
   const issuedAt=now();
   const value=data({schemaVersion:1,purpose:'documents.session',...input,tenantId:scope.tenantId,workspaceId:scope.workspaceId,productId:scope.productId,orgId:scope.orgId??null,userId:scope.actor.id,authzRevision:scope.authzRevision,issuedAt,expiresAt:issuedAt+lifetime});validate(value);const token='dg1.'+encrypt('resource',value);if(token.length>1700)throw new CloudError('CONTRACT_INVALID');return token;
  },
  open(token:string){if(!token.startsWith('dg1.')||token.length>1700)throw new CloudError('FORBIDDEN');return validate(decrypt('resource',token.slice(4)));},
  async scope(grant:DocumentResourceGrant,purpose:'resource'|'configuration'='resource'):Promise<Scope>{
   if(!issued.has(grant)||grant.expiresAt<=now())throw new CloudError('AUTH_EXPIRED');
   const allowedActions=['file.read','document.view','project.read',...(grant.mode==='edit'?['file.write','document.edit','execution.read','execution.control','execution.work']:purpose==='configuration'?['file.write']:[])];
   return authorizeScope({configured:true,authenticate:async()=>({tenantId:grant.tenantId,workspaceId:grant.workspaceId,productId:grant.productId,orgId:grant.orgId,actor:{kind:'user',id:grant.userId},mode:'obo',allowedActions,authzRevision:grant.authzRevision,expiresAtMs:grant.expiresAt})},{value:'product-resource-grant'},{workspaceId:grant.workspaceId,productId:grant.productId,action:'document.view'});
  },
  sealConfiguration(sessionId:string,value:unknown){if(!isDatabaseUuid(sessionId))throw new CloudError('CONTRACT_INVALID');return Buffer.from(encrypt('configuration:'+sessionId,value),'utf8');},
  openConfiguration(sessionId:string,bytes:Uint8Array){if(!isDatabaseUuid(sessionId))throw new CloudError('CONTRACT_INVALID');return decrypt('configuration:'+sessionId,Buffer.from(bytes).toString('utf8'));},
 });
}
