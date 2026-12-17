import {createHash} from 'node:crypto';
import {CloudError} from '../errors.js';
import {data,digest,type Data} from '../execution/contracts.js';
import {chapterContent,type ChapterContent,type Evidence,type WritingRequirement} from '../writing/content.js';
export const DELIVERY_METHOD='jadera-delivery-1';
export const MAX_OUTPUT=32*1024*1024;
export function renderFingerprint(snapshotFingerprint:string,formats:readonly string[]){
 return digest({snapshot:snapshotFingerprint,formats:[...formats].sort((a,b)=>a.localeCompare(b,'en'))});
}
export type Diagnostic={code:string;message:string;blocking:boolean};
export interface DeliveryChapter {id:string;key:string;title:string;level:number;revisionId:string;containers?:{key:string;title:string;level:number}[];content:ChapterContent;requirements:WritingRequirement[];evidence:Evidence[]}
export interface MarkdownSection {key:string;title:string;level:number;containers?:{key:string;title:string;level:number}[];requirements:WritingRequirement[];waiting:string[]}
export interface RenderSnapshot {schemaVersion:1;method:typeof DELIVERY_METHOD;format?:'md'|'docx';projectId:string;versionId:string;scope:{tenantId:string;workspaceId:string;productId:string};guardHash:string;handoffHash:string;chapterSetHash:string;configurationHash:string;projectName:string;documentName:string;tenderNumber:string;bidder:string;templateFileId:string|null;templateHash:string|null;furniture:Data;chapters:DeliveryChapter[];outline?:MarkdownSection[];reviewId:string|null;draft:boolean;diagnostics:Diagnostic[]}
export const bytesHash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
export function stableId(value:unknown){const h=digest(value);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);}
export function safeFilename(name:string,draft:boolean,format:'md'|'docx'|'pdf'){const clean=name.normalize('NFC').replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g,'').trim().replace(/\.+$/,'').slice(0,120)||'投标文件';return clean+(draft?'（草稿）':'')+'.'+format;}
export function furniture(raw:unknown):Data {
 const p=data(raw),allowed=['source','header','footer','start'];if(Object.keys(p).some(k=>!allowed.includes(k))||!['custom','template'].includes(String(p.source))||!Number.isInteger(p.start)||Number(p.start)<1||Number(p.start)>10000)throw new CloudError('CONTRACT_INVALID');
 for(const key of ['header','footer']){const row=data(p[key]);if(Object.keys(row).sort((a,b)=>String(a).localeCompare(String(b),"en")).join()!=='center,left,right'||Object.values(row).some(x=>!['none','projectName','fileName','tenderNumber','page'].includes(String(x))))throw new CloudError('CONTRACT_INVALID');}return p;
}
export function validateSnapshot(raw:unknown):RenderSnapshot {
 const p=data(raw,4194304) as unknown as RenderSnapshot;
 if(p.schemaVersion!==1||p.method!==DELIVERY_METHOD||p.format!==undefined&&!['md','docx'].includes(p.format)||!Array.isArray(p.chapters)||p.chapters.length<1&&!(p.format==='md'&&p.draft&&p.outline?.length)||p.chapters.length>100||typeof p.draft!=='boolean'||!Array.isArray(p.diagnostics))throw new CloudError('CONTRACT_INVALID');
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,hash=/^[a-f0-9]{64}$/;
 if(!p.scope||[p.projectId,p.versionId,p.scope.tenantId,p.scope.workspaceId,p.scope.productId].some(x=>typeof x!=='string'||!uuid.test(x))||[p.guardHash,p.handoffHash,p.chapterSetHash,p.configurationHash].some(x=>typeof x!=='string'||!hash.test(x))||[p.projectName,p.documentName,p.tenderNumber,p.bidder].some(x=>typeof x!=='string'||x.length>500)||p.templateFileId!==null&&(!uuid.test(p.templateFileId)||!hash.test(p.templateHash??''))||p.templateFileId===null&&p.templateHash!==null||p.diagnostics.length>1000||p.diagnostics.some(d=>typeof d.code!=='string'||typeof d.message!=='string'||d.message.length>4000||typeof d.blocking!=='boolean'))throw new CloudError('CONTRACT_INVALID');
 furniture(p.furniture);const ids=new Set<string>();let size=0;
 for(const c of p.chapters){if(ids.has(c.id)||!uuid.test(c.id)||!uuid.test(c.revisionId)||typeof c.key!=='string'||typeof c.title!=='string'||c.title.length>500||!Number.isInteger(c.level)||c.level<1||c.level>4)throw new CloudError('CONTRACT_INVALID');if(c.containers&&(!Array.isArray(c.containers)||c.containers.length>4||c.containers.some(n=>typeof n.key!=='string'||!n.key||typeof n.title!=='string'||n.title.length>500||!Number.isInteger(n.level)||n.level<1||n.level>=c.level)))throw new CloudError('CONTRACT_INVALID');ids.add(c.id);chapterContent(c.content,c.requirements,c.evidence);size+=Buffer.byteLength(JSON.stringify(c.content));}
 if(p.outline!==undefined){
  if(p.format!=='md'||!Array.isArray(p.outline)||p.outline.length<1||p.outline.length>100)throw new CloudError('CONTRACT_INVALID');
  const keys=new Set<string>();
  for(const n of p.outline){
   if(typeof n.key!=='string'||!n.key||n.key.length>100||keys.has(n.key)||typeof n.title!=='string'||n.title.length>500||!Number.isInteger(n.level)||n.level<1||n.level>4||!Array.isArray(n.waiting)||n.waiting.some(r=>typeof r!=='string'||r.length>4000)||!Array.isArray(n.requirements)||n.requirements.length>200||n.requirements.some(r=>!uuid.test(r.id)||typeof r.text!=='string'||r.text.length>4000||typeof r.category!=='string')||n.containers&&(!Array.isArray(n.containers)||n.containers.length>4||n.containers.some(c=>typeof c.key!=='string'||!c.key||typeof c.title!=='string'||c.title.length>500||!Number.isInteger(c.level)||c.level<1||c.level>=n.level)))throw new CloudError('CONTRACT_INVALID');
   keys.add(n.key);
  }
  if(p.chapters.some(c=>!keys.has(c.key))||!p.draft&&p.outline.some(n=>!p.chapters.some(c=>c.key===n.key)))throw new CloudError('CONTRACT_INVALID');
 }
 if(size>2*1024*1024)throw new CloudError('DOCUMENT_FORMAT_INVALID');return p;
}
