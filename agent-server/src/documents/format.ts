import {inflateRawSync} from 'node:zlib';
import {CloudError} from '../errors.js';
/** Validate bounded ZIP directory and actual expanded bytes, before publishing a
 * new Office revision. No XML entities, macros, HTML or external URL resolution. */
export function verifyOffice(bytes:Uint8Array,type:string):void{
 const bad=():never=>{throw new CloudError('DOCUMENT_FORMAT_INVALID');};
 if(!['docx','xlsx','pptx'].includes(type)||bytes.length<22||bytes.length>64*1024*1024)bad();
 const b=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);let eocd=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){eocd=i;break;}
 if(eocd<0)bad();const count=b.readUInt16LE(eocd+10),size=b.readUInt32LE(eocd+12),offset=b.readUInt32LE(eocd+16);
 if(b.readUInt16LE(eocd+4)||b.readUInt16LE(eocd+6)||count!==b.readUInt16LE(eocd+8)||count>4096||count<3||offset+size!==eocd)bad();
 const names=new Set<string>();let p=offset,total=0,types='';
 try{for(let i=0;i<count;i++){
  if(p+46>eocd||b.readUInt32LE(p)!==0x02014b50)bad();
  const flags=b.readUInt16LE(p+8),method=b.readUInt16LE(p+10),packed=b.readUInt32LE(p+20),length=b.readUInt32LE(p+24),nameLength=b.readUInt16LE(p+28),extra=b.readUInt16LE(p+30),comment=b.readUInt16LE(p+32),local=b.readUInt32LE(p+42);
  const name=new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(p+46,p+46+nameLength));
  if(flags&1||![0,8].includes(method)||length>32*1024*1024||length>Math.max(1024,packed*200)||names.has(name)||name.startsWith('/')||name.includes('\\')||name.split('/').includes('..')||name.includes('\0')||p+46+nameLength+extra+comment>eocd||local+30>offset||b.readUInt32LE(local)!==0x04034b50)bad();
  names.add(name);total+=length;if(total>256*1024*1024)bad();
  const start=local+30+b.readUInt16LE(local+26)+b.readUInt16LE(local+28);if(start+packed>offset)bad();
  const content=method===8?inflateRawSync(b.subarray(start,start+packed),{maxOutputLength:Math.max(1,length)}):b.subarray(start,start+packed);
  if(content.length!==length)bad();if(name==='[Content_Types].xml')types=new TextDecoder('utf-8',{fatal:true}).decode(content);
  if(/vbaProject\.bin$/i.test(name))bad();p+=46+nameLength+extra+comment;
 }}catch{bad();}
 const main={docx:'word/document.xml',xlsx:'xl/workbook.xml',pptx:'ppt/presentation.xml'}[type];
 if(p!==eocd||!main||!names.has(main)||!names.has('_rels/.rels')||!types.includes('/'+main)||/<!DOCTYPE|<!ENTITY/i.test(types))bad();
}
