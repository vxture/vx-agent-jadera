import {CloudError} from '../errors.js';
export type Format='pdf'|'markdown'|'text'|'image'|'office'|'unsupported';
export function formatOf(name:string):Format{
 const ext=name.split('.').at(-1)?.toLowerCase();
 return ext==='pdf'?'pdf':ext==='md'?'markdown':ext==='txt'?'text':['png','jpg','jpeg','webp','gif'].includes(ext??'')?'image':['docx','xlsx','pptx'].includes(ext??'')?'office':'unsupported';
}
const mime:Record<string,string>={pdf:'application/pdf',md:'text/markdown; charset=utf-8',txt:'text/plain; charset=utf-8',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'};
export function contentHeaders(name:string,hash:string){return {'content-type':mime[name.split('.').at(-1)?.toLowerCase()??'']??'application/octet-stream','content-disposition':(formatOf(name)==='unsupported'||formatOf(name)==='office'?'attachment':'inline')+"; filename*=UTF-8''"+encodeURIComponent(name),'x-content-type-options':'nosniff','cache-control':'private, no-store',etag:'"'+hash+'"','accept-ranges':'bytes','content-security-policy':"default-src 'none'; sandbox"};}
/** Range is applied only after R1 full length/hash verification. */
export function byteResponse(bytes:Uint8Array,headers:Record<string,string>,request:{range?:string|null;ifRange?:string|null;head?:boolean}={}){
 const length=bytes.length,h={...headers,'content-length':String(length)};let start=0,end=length-1,status=200;
 if(request.range&&(!request.ifRange||request.ifRange===headers.etag)){
  const m=/^bytes=(\d*)-(\d*)$/.exec(request.range);
  if(m&&(m[1]||m[2])){
   if(m[1]){start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),length-1):length-1;}
   else{const suffix=Number(m[2]);start=Math.max(0,length-suffix);end=length-1;if(suffix===0)start=length;}
  }else start=length;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=length||start>end){return {status:416,headers:{...h,'content-range':'bytes */'+length,'content-length':'0'},body:null};}
  status=206;Object.assign(h,{'content-range':`bytes ${start}-${end}/${length}`,'content-length':String(end-start+1)});
 }
 return {status,headers:h,body:request.head?null:bytes.subarray(start,end+1)};
}
export function utf8(bytes:Uint8Array){try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new CloudError('DOCUMENT_FORMAT_INVALID');}}
function validateUtf8(bytes:Uint8Array){
 try{const decoder=new TextDecoder('utf-8',{fatal:true});for(let offset=0;offset<bytes.length;offset+=1048576)decoder.decode(bytes.subarray(offset,offset+1048576),{stream:true});decoder.decode();}
 catch{throw new CloudError('DOCUMENT_FORMAT_INVALID');}
}
export function verifyReadable(name:string,bytes:Uint8Array){
 const format=formatOf(name),ext=name.split('.').at(-1)?.toLowerCase(),head=bytes.subarray(0,16),ascii=new TextDecoder('latin1').decode(head);
 const fail=()=>{throw new CloudError('DOCUMENT_FORMAT_INVALID');};
 if(!bytes.length)fail();
 if(format==='pdf'&&!ascii.startsWith('%PDF-'))fail();
 if(format==='text'||format==='markdown')validateUtf8(bytes);
 if(format==='image'){
  let width=0,height=0;const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(ext==='png'){if(bytes.length<24||!head.subarray(0,8).every((v,i)=>v===[137,80,78,71,13,10,26,10][i]))fail();width=view.getUint32(16);height=view.getUint32(20);}
  else if(ext==='gif'){if(bytes.length<10||!/^GIF8[79]a/.test(ascii))fail();width=view.getUint16(6,true);height=view.getUint16(8,true);}
  else if(ext==='jpg'||ext==='jpeg'){
   if(head[0]!==255||head[1]!==216)fail();let p=2;
   while(p+4<bytes.length){if(bytes[p]!==255)break;const marker=bytes[p+1]!,len=view.getUint16(p+2);if(len<2||p+len+2>bytes.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){if(len<8)fail();height=view.getUint16(p+5);width=view.getUint16(p+7);break;}p+=len+2;}
  }else if(ext==='webp'){
   if(bytes.length<30||!ascii.startsWith('RIFF')||ascii.slice(8,12)!=='WEBP')fail();
   if(ascii.slice(12,16)==='VP8X'){width=1+(bytes[24]!|bytes[25]!<<8|bytes[26]!<<16);height=1+(bytes[27]!|bytes[28]!<<8|bytes[29]!<<16);}
   else if(ascii.slice(12,16)==='VP8 '){if(bytes[23]!==157||bytes[24]!==1||bytes[25]!==42)fail();width=view.getUint16(26,true)&0x3fff;height=view.getUint16(28,true)&0x3fff;}
   else if(ascii.slice(12,16)==='VP8L'){if(bytes[20]!==47)fail();const bits=view.getUint32(21,true);width=1+(bits&0x3fff);height=1+((bits>>>14)&0x3fff);}
  }
  if(!width||!height||width*height>50000000)fail();
 }
}
