import http from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {deflateRawSync} from 'node:zlib';
export function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
export function officeBytes(text='合成内部文件',type='docx'){
 const main={docx:'word/document.xml',xlsx:'xl/workbook.xml',pptx:'ppt/presentation.xml'}[type],files=[['[Content_Types].xml',`<Types><Override PartName="/${main}" ContentType="application/test+xml"/></Types>`],['_rels/.rels','<Relationships/>'],[main,`<document><text>${text}</text></document>`]];
 const local=[],central=[];let offset=0;
 for(const [name,value] of files){const n=Buffer.from(name),bytes=Buffer.from(value),packed=deflateRawSync(bytes),header=Buffer.alloc(30),entry=Buffer.alloc(46),crc=crc32(bytes);
  header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(8,8);header.writeUInt32LE(crc,14);header.writeUInt32LE(packed.length,18);header.writeUInt32LE(bytes.length,22);header.writeUInt16LE(n.length,26);
  entry.writeUInt32LE(0x02014b50);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt16LE(8,10);entry.writeUInt32LE(crc,16);entry.writeUInt32LE(packed.length,20);entry.writeUInt32LE(bytes.length,24);entry.writeUInt16LE(n.length,28);entry.writeUInt32LE(offset,42);
  local.push(header,n,packed);central.push(entry,n);offset+=header.length+n.length+packed.length;
 }const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end]);
}
/** Protocol fixture only; this is not a Document Server or real Office proof. */
export async function officeFixture(options={}){
 let clockOffset=0;
 const sessions=new Map(),outputs=new Map(),interruptedDownloads=new Set(),heldDownloads=new Map(),counts={create:0,read:0,renew:0,download:0},flags={dropCreate:false,modeWrong:false,badBinding:false,redirect:false,noChanges:false,conflictAfterDownload:false},now={get value(){return Date.now()+clockOffset;},set value(value){clockOffset=value-Date.now();}};let origin;
 const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,origin);let raw='';for await(const c of req)raw+=c;const body=raw?JSON.parse(raw):{},json=(v,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(v));};
  if(u.pathname==='/web-apps/apps/api/documents/api.js'){
   res.writeHead(200,{'content-type':'application/javascript'});res.end(`window.DocsAPI={DocEditor:class{constructor(id,c){this.c=c;const box=document.getElementById(id);box.innerHTML='<textarea aria-label="Office fixture text">Synthetic Office UI</textarea>';const edit=box.querySelector('textarea');edit.readOnly=c.editorConfig.mode!=='edit';edit.oninput=()=>c.events.onDocumentStateChange({data:true});c.events.onAppReady();}destroyEditor(){window.__jaderaOfficeFixtureDestroyed=(window.__jaderaOfficeFixtureDestroyed||0)+1;if(this.c.editorConfig.mode==='edit')fetch('${origin}/fixture-save?key='+encodeURIComponent(this.c.document.key),{mode:'no-cors'});}}}`);return;
  }
  if(u.pathname==='/fixture-save'){const row=[...sessions.values()].find(x=>x.editorConfig.document.key===u.searchParams.get('key'));if(row){const path='/cache/files/'+randomUUID()+'/output.docx',status=flags.noChanges?4:2,url=flags.noChanges?null:origin+path;if(url)outputs.set(path,officeBytes('browser saved bytes'));row.events.push({eventId:createHash('sha256').update(JSON.stringify([row.sessionId,status,url])).digest('hex'),status,saveUrl:url,receivedAt:new Date(now.value).toISOString()});}res.writeHead(200,{'access-control-allow-origin':'*'});res.end();return;}
  if(u.pathname.startsWith('/cache/files/')){counts.download++;if(flags.redirect){res.writeHead(302,{location:'https://untrusted.invalid/output'});res.end();return;}const bytes=outputs.get(u.pathname);if(!bytes)return json({},404);
   const held=heldDownloads.get(u.pathname);if(held){heldDownloads.delete(u.pathname);res.once('close',held.closed);res.writeHead(200,{'content-type':'application/octet-stream','content-length':String(bytes.length)});const half=Math.floor(bytes.length/2);res.write(bytes.subarray(0,half));held.started();await held.release;if(!res.destroyed)res.end(bytes.subarray(half));held.finished();return;}
   if(interruptedDownloads.delete(u.pathname)){res.writeHead(200,{'content-type':'application/octet-stream','content-length':String(bytes.length)});res.write(bytes.subarray(0,Math.floor(bytes.length/2)));setTimeout(()=>res.destroy(),30);return;}
   if(flags.conflictAfterDownload){flags.conflictAfterDownload=false;const row=[...sessions.values()].find(x=>x.events.some(e=>e.saveUrl===origin+u.pathname));if(row){const path='/cache/files/'+randomUUID()+'/output.docx',url=origin+path;outputs.set(path,officeBytes('contradictory later save'));row.events.push({eventId:createHash('sha256').update(JSON.stringify([row.sessionId,2,url])).digest('hex'),status:2,saveUrl:url,receivedAt:new Date(now.value).toISOString()});}}
   res.writeHead(200,{'content-type':'application/octet-stream'});res.end(bytes);return;}
  if(u.pathname==='/platform/entitlements'&&options.workspaceId)return json({workspace_id:options.workspaceId,product:'bidproposal',status:'active',tier:'starter',bundled:false});
  if(!req.headers.authorization?.startsWith('Bearer '))return json({},401);
  if(u.pathname==='/platform/office/sessions'&&req.method==='POST'){
   counts.create++;const id=randomUUID(),lease=new Date(now.value+900000).toISOString(),deadline=new Date(now.value+8*3600000).toISOString(),expiry=new Date(now.value+8*3600000+900000).toISOString();
   const row={sessionId:id,...body,version:flags.badBinding?randomUUID():body.version,expiresAt:expiry,editDeadline:deadline,leaseExpiresAt:lease,admissionExpiresAt:new Date(now.value+300000).toISOString(),renewAfterSeconds:300,documentServerOrigin:origin,authorization:'product_asserted_acl',events:[],saveState:'product_cas_required',editorConfig:{document:{key:createHash('sha256').update(body.resourceId).digest('hex'),fileType:body.fileType,title:body.title,url:body.downloadUrl,permissions:{edit:body.mode==='edit'}},editorConfig:{mode:flags.modeWrong?'edit':body.mode,callbackUrl:origin+'/platform/office/sessions/'+id+'/callback'},token:'header.payload.signature'}};
   sessions.set(id,row);if(flags.dropCreate){req.socket.destroy();return;}return json(row);
  }
  const parts=u.pathname.split('/'),row=sessions.get(parts[4]);if(!row)return json({},404);
  if(parts[5]==='renew'){counts.renew++;if(now.value>=Date.parse(row.leaseExpiresAt)||now.value>=Date.parse(row.editDeadline))return json({},410);if(body.resourceId!==row.resourceId||body.version!==row.version||body.aclRevision!==row.aclRevision)return json({},409);row.leaseExpiresAt=new Date(Math.min(now.value+900000,Date.parse(row.editDeadline))).toISOString();return json({sessionId:row.sessionId,leaseExpiresAt:row.leaseExpiresAt,editDeadline:row.editDeadline,expiresAt:row.expiresAt,renewAfterSeconds:300});}
  counts.read++;return json(row);
 }catch{res.writeHead(500);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 return {origin,sessions,outputs,interruptedDownloads,heldDownloads,flags,counts,now,event(sessionId,status,bytes=officeBytes('已编辑')){const row=sessions.get(sessionId),path='/cache/files/'+randomUUID()+'/output.docx',url=[2,6].includes(status)?origin+path:null;if(url)outputs.set(path,bytes);const e={eventId:createHash('sha256').update(JSON.stringify([sessionId,status,url])).digest('hex'),status,saveUrl:url,receivedAt:new Date(now.value).toISOString()};row.events.push(e);return e;},async close(){server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
