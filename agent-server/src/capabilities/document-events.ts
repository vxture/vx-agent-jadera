import {createHash,createPublicKey,verify,type KeyObject} from 'node:crypto';
import {CloudError} from '../errors.js';
import {data} from '../execution/contracts.js';
import {isDatabaseUuid} from '../persistence/postgres.js';

export interface DocumentEvent {type:'office.document.save';id:string;sessionId:string;documentKey:string;resourceId:string;version:string;status:1|2|3|4|6|7;saveUrl:string|null;workspace_id:string;tenant_id:string;product:string;release_channel:'stable'|'beta'|'canary';occurred_at:number;forcesavetype:number|null;lastsave:number|null}
const hex=/^[a-f0-9]{64}$/,identifier=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const denied=():never=>{throw new CloudError('FORBIDDEN');};
const decode=(value:string)=>{if(!/^[A-Za-z0-9_-]+$/.test(value))return denied();const b=Buffer.from(value,'base64url');if(b.toString('base64url')!==value)return denied();return b;};

/** Event-only verification: the product's independent resource grant supplies rights. */
export function createDocumentEventVerifier(options:{issuer:string;product:string;publicKeys:()=>Promise<Record<string,unknown>>;now?:()=>number}){
 const issuer=new URL(options.issuer).origin,now=options.now??Date.now;let keys=new Map<string,KeyObject>(),loaded=0,attempted=Number.NEGATIVE_INFINITY,pending:Promise<void>|undefined;
 const refresh=async()=>{
  if(pending)return pending;if(now()-attempted<30000)throw new CloudError('DEPENDENCY_UNAVAILABLE');attempted=now();
  pending=(async()=>{const value=await options.publicKeys();if(!Array.isArray(value.keys)||value.keys.length<1||value.keys.length>8)throw new CloudError('CAPABILITY_PROTOCOL');const next=new Map<string,KeyObject>();
   for(const raw of value.keys){const k=data(raw);if(k.kty!=='OKP'||k.crv!=='Ed25519'||k.alg!=='EdDSA'||k.use!=='sig'||typeof k.kid!=='string'||!identifier.test(k.kid)||typeof k.x!=='string'||decode(k.x).length!==32||next.has(k.kid)||Object.keys(k).some(name=>!['kty','crv','alg','use','kid','x'].includes(name)))throw new CloudError('CAPABILITY_PROTOCOL');next.set(k.kid,createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:k.x},format:'jwk'}));}
   keys=next;loaded=now();})().finally(()=>{pending=undefined;});return pending;
 };
 return Object.freeze({async verify(raw:Uint8Array,headers:{signature:string|null;event:string|null;delivery:string|null}):Promise<DocumentEvent>{
  if(raw.length<2||raw.length>65536||headers.event!=='office.document.save'||typeof headers.signature!=='string'||headers.signature.length>8192)return denied();
  const parts=headers.signature.split('.');if(parts.length!==3)return denied();let head:ReturnType<typeof data>,claims:ReturnType<typeof data>,event:ReturnType<typeof data>;
  try{head=data(JSON.parse(decode(parts[0]!).toString('utf8')));claims=data(JSON.parse(decode(parts[1]!).toString('utf8')));event=data(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)));}catch{return denied();}
  if(head.alg!=='EdDSA'||head.typ!=='vxture-service-event+jwt'||typeof head.kid!=='string'||!identifier.test(head.kid)||Object.keys(head).some(k=>!['alg','typ','kid'].includes(k)))return denied();
  if(!keys.size||now()-loaded>=300000)await refresh();if(!keys.has(head.kid))await refresh();const key=keys.get(head.kid);if(!key)return denied();
  const signature=decode(parts[2]!);if(signature.length!==64||!verify(null,Buffer.from(parts[0]+'.'+parts[1]),key,signature))return denied();
  const seconds=Math.floor(now()/1000);if(claims.iss!==issuer||claims.aud!==options.product||claims.scope!=='event:documents.save'||!Number.isSafeInteger(claims.iat)||!Number.isSafeInteger(claims.exp)||Number(claims.iat)>seconds+5||Number(claims.exp)<=seconds||Number(claims.exp)<=Number(claims.iat)||Number(claims.exp)-Number(claims.iat)>300||claims.body_sha256!==createHash('sha256').update(raw).digest('hex')||claims.event_id!==event.id)return denied();
  const fields=['type','id','sessionId','documentKey','resourceId','version','status','saveUrl','workspace_id','tenant_id','product','release_channel','occurred_at','forcesavetype','lastsave'];
  if(Object.keys(event).length!==fields.length||Object.keys(event).some(k=>!fields.includes(k))||event.type!=='office.document.save'||event.product!==options.product||headers.delivery!==event.id||typeof event.id!=='string'||!hex.test(event.id)||!isDatabaseUuid(event.sessionId)||typeof event.documentKey!=='string'||!hex.test(event.documentKey)||!isDatabaseUuid(event.tenant_id)||!isDatabaseUuid(event.workspace_id)||typeof event.resourceId!=='string'||!identifier.test(event.resourceId)||typeof event.version!=='string'||!identifier.test(event.version)||typeof event.status!=='number'||![1,2,3,4,6,7].includes(event.status)||!['stable','beta','canary'].includes(String(event.release_channel))||!Number.isSafeInteger(event.occurred_at)||Number(event.occurred_at)>seconds+30||!(event.forcesavetype===null||Number.isSafeInteger(event.forcesavetype))||!(event.lastsave===null||typeof event.lastsave==='number'&&Number.isFinite(event.lastsave))||([2,6].includes(Number(event.status))?typeof event.saveUrl!=='string'||event.saveUrl.length>4096:event.saveUrl!==null))return denied();
  return event as unknown as DocumentEvent;
 }});
}
