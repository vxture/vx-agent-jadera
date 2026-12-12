import {CloudError} from '../errors.js';
import {object,readJson,readBytes,type HttpPort} from '../platform/http.js';
import {isDatabaseUuid} from '../persistence/postgres.js';

export interface SharedOfficeInput {resourceId:string;version:string;title:string;fileType:'docx'|'xlsx'|'pptx';mode:'view'|'edit';downloadUrl:string;saveCallbackUrl:string;permissions?:Partial<Record<'download'|'print'|'copy'|'comment'|'review',boolean>>}
export interface SharedOfficeSession {sessionId:string;resourceId:string;version:string;documentServerOrigin:string;editorConfig:Record<string,unknown>;saveState:'product_save_required'}

/** Shared service 6642f34d: admission and original bytes, no remote lease/event API. */
export function createSharedOfficeClient(admission:HttpPort,documents:HttpPort,config:{documentOrigin:string;engineOrigin?:string}){
 const server=new URL(config.documentOrigin).origin,engine=config.engineOrigin?new URL(config.engineOrigin).origin:null;
 // Expected engine-only fields in the native config. The product never requests
 // this private address; admission and candidate downloads use the HttpPorts.
 const nativeAddress=(u:URL)=>engine?u.origin===engine:u.protocol==='http:'&&u.hostname==='documents-adapter'&&u.port==='8080';
 const url=(raw:unknown)=>{try{if(typeof raw!=='string'||raw.length>4096)throw Error();const u=new URL(raw);if(u.username||u.password||u.hash||!['http:','https:'].includes(u.protocol)||/%2f|%5c|\\/i.test(u.pathname))throw Error();return u;}catch{throw new CloudError('CAPABILITY_PROTOCOL');}};
 return Object.freeze({
  async create(token:string,input:SharedOfficeInput):Promise<SharedOfficeSession>{
   const r=await admission.send('/capabilities/v1/documents/sessions',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(input)});
   if([401,403].includes(r.status))throw new CloudError('AUTH_EXPIRED');if(r.status>=500)throw new CloudError('DEPENDENCY_UNAVAILABLE');if(r.status!==200)throw new CloudError('CAPABILITY_PROTOCOL');
   const v=await readJson(r),editor=object(v.editorConfig),document=object(editor.document),settings=object(editor.editorConfig),permissions=object(document.permissions);
   if(!isDatabaseUuid(v.sessionId)||v.resourceId!==input.resourceId||v.version!==input.version||v.documentServerOrigin!==server||v.saveState!=='product_save_required'||document.fileType!==input.fileType||document.title!==input.title||typeof document.key!=='string'||!/^[a-f0-9]{64}$/.test(document.key)||settings.mode!==input.mode||permissions.edit!==(input.mode==='edit')||typeof editor.token!=='string'||editor.token.length>16384||editor.token.split('.').length!==3)throw new CloudError('CAPABILITY_PROTOCOL');
   for(const [key,value] of Object.entries(input.permissions??{}))if(permissions[key]!==value)throw new CloudError('CAPABILITY_PROTOCOL');
   const source=url(document.url),callback=url(settings.callbackUrl),base='/internal/documents/sessions/'+v.sessionId;
   if(!nativeAddress(source)||source.pathname!==base+'/source'||source.searchParams.size!==1||!/^[a-f0-9]{64}$/.test(source.searchParams.get('proof')??'')||!nativeAddress(callback)||callback.pathname!==base+'/callback'||callback.search)throw new CloudError('CAPABILITY_PROTOCOL');
   return v as unknown as SharedOfficeSession;
  },
  async publicKeys(){const r=await documents.send('/.well-known/jwks.json',{headers:{accept:'application/json'}});if(r.status!==200)throw new CloudError('DEPENDENCY_UNAVAILABLE');try{return object(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBytes(r,32768))));}catch{throw new CloudError('CAPABILITY_PROTOCOL');}},
  async fetchCandidate(value:string,signal:AbortSignal){
   const u=url(value);if(u.origin!==server||!/^\/(?:[0-9][^/]*\/)?cache\/files\//.test(u.pathname))throw new CloudError('CAPABILITY_PROTOCOL');
   const r=await documents.send(u.pathname+u.search,{signal});if([404,410].includes(r.status))throw new CloudError('DOCUMENT_SAVE_UNAVAILABLE');if(r.status!==200)throw new CloudError('CAPABILITY_TRANSPORT');return readBytes(r,64*1024*1024);
  },
 });
}
