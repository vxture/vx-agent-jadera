import {unzipSync,zipSync,strToU8,type Zippable} from 'fflate';
import {DOMParser} from '@xmldom/xmldom';
import {CloudError} from '../errors.js';
export type PartMap=Record<string,Uint8Array>;
const decode=(v:Uint8Array)=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(v);}catch{throw new CloudError('DOCUMENT_FORMAT_INVALID');}};
const crc=(v:Uint8Array)=>{let c=0xffffffff;for(const x of v){c^=x;for(let n=0;n<8;n++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
const invalid=():never=>{throw new CloudError('DOCUMENT_FORMAT_INVALID');};
export function xmlSafe(xml:string){
 if(xml.length>8*1024*1024||/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml))invalid();
 if((xml.match(/</g)?.length??0)>200000)invalid();try{new DOMParser({onError:invalid}).parseFromString(xml,'application/xml');}catch{invalid();}
}
export function readPackage(bytes:Uint8Array):PartMap {
 if(bytes.length<22||bytes.length>32*1024*1024)invalid();const b=Buffer.from(bytes);let eocd=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){eocd=i;break;}
 if(eocd<0||b.readUInt16LE(eocd+4)||b.readUInt16LE(eocd+6))invalid();const count=b.readUInt16LE(eocd+10),offset=b.readUInt32LE(eocd+16);if(count>512||offset+b.readUInt32LE(eocd+12)!==eocd)invalid();
 const seen=new Set<string>(),checks=new Map<string,{size:number;crc:number}>(),ranges:{a:number;b:number}[]=[];let cursor=offset,total=0;
 for(let i=0;i<count;i++){
  if(cursor+46>eocd||b.readUInt32LE(cursor)!==0x02014b50)invalid();const flags=b.readUInt16LE(cursor+8),packed=b.readUInt32LE(cursor+20),size=b.readUInt32LE(cursor+24),n=b.readUInt16LE(cursor+28),extra=b.readUInt16LE(cursor+30),comment=b.readUInt16LE(cursor+32),name=decode(b.subarray(cursor+46,cursor+46+n));const method=b.readUInt16LE(cursor+10),local=b.readUInt32LE(cursor+42);
  if(cursor+46+n+extra+comment>eocd||![0,8].includes(method)||local+30>offset||b.readUInt32LE(local)!==0x04034b50||b.readUInt16LE(local+6)!==flags||b.readUInt16LE(local+8)!==method)invalid();const localName=b.readUInt16LE(local+26),start=local+30+localName+b.readUInt16LE(local+28);if(decode(b.subarray(local+30,local+30+localName))!==name||start+packed>offset||ranges.some(r=>local<r.b&&start+packed>r.a))invalid();ranges.push({a:local,b:start+packed});checks.set(name,{size,crc:b.readUInt32LE(cursor+16)});
  if(flags&1||!name||name.startsWith('/')||name.includes('\\')||name.split('/').some(p=>p==='..'||p==='.')||/[\x00-\x1f:]/.test(name)||seen.has(name.toLowerCase())||size>16*1024*1024||size>Math.max(1048576,packed*200)||((b.readUInt32LE(cursor+38)>>>16)&0xf000)===0xa000)invalid();
  total+=size;if(total>48*1024*1024)invalid();seen.add(name.toLowerCase());cursor+=46+n+extra+comment;
 }if(cursor!==eocd)invalid();
 let parts:PartMap;try{parts=unzipSync(bytes);}catch{invalid();}let actual=0;
 for(const [name,value] of Object.entries(parts!)){actual+=value.length;if(actual>48*1024*1024||checks.get(name)?.size!==value.length||checks.get(name)?.crc!==crc(value))invalid();if(/\.xml$|\.rels$/i.test(name))xmlSafe(decode(value));}
 if(!parts!['word/document.xml']||!parts!['[Content_Types].xml'])invalid();validateRelationships(parts!);return parts!;
}
export function writePackage(parts:PartMap){const entries:Zippable={};for(const name of Object.keys(parts).sort((a,b)=>String(a).localeCompare(String(b),"en")))entries[name]=[parts[name]!,{mtime:new Date('2020-01-01T00:00:00Z')}];return zipSync(entries,{level:6});}
export const readXml=(parts:PartMap,name:string)=>parts[name]?decode(parts[name]!):'';
export function documentText(parts:PartMap){const dom=new DOMParser({onError:invalid}).parseFromString(readXml(parts,'word/document.xml'),'application/xml');return Array.from(dom.getElementsByTagNameNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main','t')).map(n=>n.textContent??'').join('');}
export function putXml(parts:PartMap,name:string,xml:string){xmlSafe(xml);parts[name]=strToU8(xml);}
export interface TemplatePlan {parts:PartMap;font:string|null;page:{width:number;height:number;top:number;bottom:number;left:number;right:number}|null;headers:string[];footers:string[];hasBody:boolean}
export function analyzeTemplate(bytes:Uint8Array):TemplatePlan {
 const parts=readPackage(bytes);let font:string|null=null;const headers:string[]=[],footers:string[]=[];
 for(const [name,value] of Object.entries(parts)){
  if(/vbaProject|embeddings\/|activeX\/|customXml\/|\.bin$|connections|externalLinks/i.test(name))invalid();
  if(/\.rels$/i.test(name)){const xml=decode(value);if(/TargetMode\s*=\s*["']External/i.test(xml)||/Target\s*=\s*["'](?:https?:|file:|\\|\/|\.\.)/i.test(xml))invalid();}
  if(name.endsWith('.xml')){const xml=decode(value),dom=new DOMParser({onError:invalid}).parseFromString(xml,'application/xml');let instructions='';for(const node of Array.from(dom.getElementsByTagName('*'))){if(['altChunk','object','oleObject','dataBinding'].includes(node.localName??''))invalid();if(node.localName==='instrText')instructions+=' '+(node.textContent??'');if(node.localName==='fldSimple')instructions+=' '+(node.getAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main','instr')??'');if(node.localName==='sdt'&&!Array.from(node.getElementsByTagName('*')).some(n=>n.localName==='docPartGallery'&&n.getAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main','val')==='Table of Contents'))invalid();}if(/(?:INCLUDE\s*TEXT|INCLUDE\s*PICTURE|DDE\s*AUTO|\bDDE\b|\bLINK\b|DATABASE|MACROBUTTON)/i.test(instructions.replace(/\s/g,'')))invalid();if(/<(?:\w+:)?(?:altChunk|object|oleObject)\b/i.test(xml)||/<w:instrText[^>]*>[^<]*\b(?:INCLUDETEXT|INCLUDEPICTURE|DDEAUTO|LINK)\b/i.test(xml)||/<w:fldSimple[^>]*w:instr=["'][^"']*\b(?:INCLUDETEXT|INCLUDEPICTURE|DDEAUTO|LINK)\b/i.test(xml))invalid();
   if(/word\/header\d*\.xml$/.test(name))headers.push(name);if(/word\/footer\d*\.xml$/.test(name))footers.push(name);
  }
 }
 const styles=readXml(parts,'word/styles.xml');font=/w:eastAsia=["']([^"']+)["']/.exec(styles)?.[1]??null;if(font&&(!/^[\p{L}\p{N} ._-]{1,80}$/u.test(font)))invalid();
 const doc=readXml(parts,'word/document.xml'),size=/<w:pgSz\b([^>]*)\/>/.exec(doc)?.[1],margin=/<w:pgMar\b([^>]*)\/>/.exec(doc)?.[1];
 const val=(s:string|undefined,k:string,d:number)=>Number(new RegExp('w:'+k+'=["\'](\\d+)["\']').exec(s??'')?.[1]??d);
 const page=size||margin?{width:val(size,'w',11906),height:val(size,'h',16838),top:val(margin,'top',1440),bottom:val(margin,'bottom',1440),left:val(margin,'left',1440),right:val(margin,'right',1440)}:null;
 if(page&&(page.width<5000||page.width>24000||page.height<5000||page.height>24000||page.left+page.right>page.width-2000||page.top+page.bottom>page.height-2000))invalid();
 return {parts,font,page,headers,footers,hasBody:/<w:t[ >]/.test(doc)};
}

function validateRelationships(parts:PartMap){
 const ns='http://schemas.openxmlformats.org/package/2006/relationships',ct='http://schemas.openxmlformats.org/package/2006/content-types';
 const parse=(v:string)=>new DOMParser({onError:invalid}).parseFromString(v,'application/xml');
 if(!parts['_rels/.rels'])invalid();
 for(const name of Object.keys(parts).filter(n=>n.endsWith('.rels'))){const root=name==='_rels/.rels',owner=root?'':name.replace(/(^|\/)_rels\//,'$1').replace(/\.rels$/,''),base=owner.split('/').slice(0,-1),dom=parse(readXml(parts,name)),ids=new Set<string>();if(dom.documentElement?.namespaceURI!==ns||!root&&!parts[owner]&&dom.getElementsByTagNameNS(ns,'Relationship').length>0)invalid();
  for(const rel of Array.from(dom.getElementsByTagNameNS(ns,'Relationship'))){const id=rel.getAttribute('Id'),target=rel.getAttribute('Target')??'',mode=rel.getAttribute('TargetMode');if(!id||ids.has(id)||!target||!rel.getAttribute('Type'))invalid();ids.add(id!);if(mode==='External')continue;if(mode&&mode!=='Internal')invalid();let value:string;try{value=decodeURIComponent(target.split('#')[0]!);}catch{invalid();}if(/[\x00-\x1f\\:]/.test(value!))invalid();const path=value!.startsWith('/')?[]:[...base];for(const part of value!.replace(/^\//,'').split('/')){if(part==='..'){if(!path.length)invalid();path.pop();}else if(part&&part!=='.')path.push(part);}if(!parts[path.join('/')])invalid();}
  if(!root&&parts[owner]&&owner.endsWith('.xml'))for(const node of Array.from(parse(readXml(parts,owner)).getElementsByTagName('*')))for(const attr of Array.from(node.attributes))if(attr.namespaceURI==='http://schemas.openxmlformats.org/officeDocument/2006/relationships'&&!ids.has(attr.value))invalid();
 }
 const types=parse(readXml(parts,'[Content_Types].xml'));if(types.documentElement?.namespaceURI!==ct)invalid();const overrides=new Set<string>(),extensions=new Set<string>();for(const n of Array.from(types.getElementsByTagNameNS(ct,'Override'))){const name=n.getAttribute('PartName')??'';if(!name.startsWith('/')||overrides.has(name)||!parts[name.slice(1)])invalid();overrides.add(name);}for(const n of Array.from(types.getElementsByTagNameNS(ct,'Default'))){const ext=n.getAttribute('Extension')??'';if(!ext||extensions.has(ext.toLowerCase()))invalid();extensions.add(ext.toLowerCase());}for(const name of Object.keys(parts))if(name!=='[Content_Types].xml'&&!name.endsWith('/')&&!overrides.has('/'+name)&&!extensions.has(name.split('.').at(-1)!.toLowerCase()))invalid();
}
