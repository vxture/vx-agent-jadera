import {CloudError} from '../errors.js';
import {object,readJson,readBytes,type HttpPort} from '../platform/http.js';
import {isDatabaseUuid} from '../persistence/postgres.js';
import {createHash} from 'node:crypto';
export interface OfficeInput {resourceId:string;version:string;title:string;fileType:'docx'|'xlsx'|'pptx';mode:'view'|'edit';downloadUrl:string;aclRevision:string}
export interface OfficeSession {sessionId:string;resourceId:string;version:string;aclRevision:string;expiresAt:string;editDeadline:string;leaseExpiresAt:string;admissionExpiresAt:string;renewAfterSeconds:number;documentServerOrigin:string;editorConfig:Record<string,unknown>}
export interface OfficeEvent {eventId:string;status:number;saveUrl:string|null;receivedAt:string}
const timestamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export function createOfficeClient(http:HttpPort,documentHttp:HttpPort,config:{documentOrigin:string;callbackOrigin:string;now?:()=>number}){
 const now=config.now??Date.now,server=new URL(config.documentOrigin).origin,callback=new URL(config.callbackOrigin).origin;
 const json=async(path:string,token:string,body?:object,signal?:AbortSignal)=>{const r=await http.send(path,{headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{method:'POST' as const,body:JSON.stringify(body)}:{}),...(signal?{signal}:{})});if([401,403,410].includes(r.status))throw new CloudError('AUTH_EXPIRED');if(r.status>=500)throw new CloudError('DEPENDENCY_UNAVAILABLE');if(r.status!==200)throw new CloudError('CAPABILITY_PROTOCOL');return readJson(r);};
 const savePath=(value:string)=>{let u:URL;try{u=new URL(value);}catch{throw new CloudError('CAPABILITY_PROTOCOL');}if(u.origin!==server||u.username||u.password||u.hash||!u.pathname.startsWith('/cache/files/')||/%2f|%5c|\\/i.test(u.pathname))throw new CloudError('CAPABILITY_PROTOCOL');return u.pathname+u.search;};
 const binding=(v:Record<string,unknown>,i:Pick<OfficeInput,'resourceId'|'version'|'aclRevision'>)=>{if(v.resourceId!==i.resourceId||v.version!==i.version||v.aclRevision!==i.aclRevision)throw new CloudError('CAPABILITY_PROTOCOL');};
 return Object.freeze({
  async create(token:string,input:OfficeInput):Promise<OfficeSession>{
   const v=await json('/platform/office/sessions',token,input);binding(v,input);
   if(!isDatabaseUuid(v.sessionId)||v.documentServerOrigin!==server||v.authorization!=='product_asserted_acl'||!timestamp(v.expiresAt)||!timestamp(v.editDeadline)||!timestamp(v.leaseExpiresAt)||!timestamp(v.admissionExpiresAt)||!Number.isInteger(v.renewAfterSeconds)||Number(v.renewAfterSeconds)<1||Number(v.renewAfterSeconds)>900)throw new CloudError('CAPABILITY_PROTOCOL');
   const editor=object(v.editorConfig),document=object(editor.document),settings=object(editor.editorConfig),permissions=object(document.permissions);
   if(typeof editor.token!=='string'||editor.token.split('.').length!==3||document.url!==input.downloadUrl||document.fileType!==input.fileType||document.title!==input.title||typeof document.key!=='string'||settings.mode!==input.mode||permissions.edit!==(input.mode==='edit')||typeof settings.callbackUrl!=='string'||new URL(settings.callbackUrl).origin!==callback||new URL(settings.callbackUrl).pathname!=='/platform/office/sessions/'+v.sessionId+'/callback')throw new CloudError('CAPABILITY_PROTOCOL');
   if(Date.parse(String(v.leaseExpiresAt))<=now()||Date.parse(String(v.editDeadline))<Date.parse(String(v.leaseExpiresAt))||Date.parse(String(v.expiresAt))<Date.parse(String(v.editDeadline))||Date.parse(String(v.admissionExpiresAt))<=now())throw new CloudError('CAPABILITY_PROTOCOL');
   return v as unknown as OfficeSession;
  },
  async read(token:string,sessionId:string,input:OfficeInput,signal?:AbortSignal){
   if(!isDatabaseUuid(sessionId))throw new CloudError('CONTRACT_INVALID');const v=await json('/platform/office/sessions/'+sessionId,token,undefined,signal);binding(v,input);
   if(v.sessionId!==sessionId||!Array.isArray(v.events)||v.events.length>64||v.saveState!=='product_cas_required')throw new CloudError('CAPABILITY_PROTOCOL');
   const unique=new Map<string,OfficeEvent>();
   for(const raw of v.events){const e=object(raw);if(typeof e.eventId!=='string'||!/^[0-9a-f]{64}$/.test(e.eventId)||typeof e.status!=='number'||![1,2,3,4,6,7].includes(e.status)||!timestamp(e.receivedAt)||Date.parse(String(e.receivedAt))>now()+30000||([2,6].includes(e.status)?typeof e.saveUrl!=='string'||!e.saveUrl:e.saveUrl!==null)||e.eventId!==createHash('sha256').update(JSON.stringify([sessionId,e.status,e.saveUrl])).digest('hex'))throw new CloudError('CAPABILITY_PROTOCOL');
    if(typeof e.saveUrl==='string')savePath(e.saveUrl);
    const event:OfficeEvent={eventId:e.eventId,status:e.status,saveUrl:e.saveUrl as string|null,receivedAt:e.receivedAt as string},old=unique.get(event.eventId);
    if(old&&JSON.stringify(old)!==JSON.stringify(event))throw new CloudError('CAPABILITY_PROTOCOL');unique.set(event.eventId,event);
   }
   return {...v,events:[...unique.values()],eventWindowFull:v.events.length===64};
  },
  async renew(token:string,sessionId:string,input:OfficeInput){
   const v=await json('/platform/office/sessions/'+sessionId+'/renew',token,{resourceId:input.resourceId,version:input.version,aclRevision:input.aclRevision});
   if(v.sessionId!==sessionId||!timestamp(v.leaseExpiresAt)||!timestamp(v.editDeadline)||!timestamp(v.expiresAt)||Date.parse(String(v.leaseExpiresAt))<=now()||Date.parse(String(v.leaseExpiresAt))>Date.parse(String(v.editDeadline)))throw new CloudError('CAPABILITY_PROTOCOL');return v;
  },
  async fetchCandidate(url:string,signal:AbortSignal){
   const r=await documentHttp.send(savePath(url),{signal});if([404,410].includes(r.status))throw new CloudError('DOCUMENT_SAVE_UNAVAILABLE');if(r.status!==200)throw new CloudError('CAPABILITY_TRANSPORT');
   try{return await readBytes(r,64*1024*1024);}
   catch(error){if(error instanceof CloudError)throw error;throw new CloudError('CAPABILITY_TRANSPORT');}
  },
 });
}
