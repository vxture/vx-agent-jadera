import {NextResponse} from 'next/server';
import {appOrigin,runtime,sameOrigin} from '../../../../server/runtime';
import {businessWritesAllowed} from '../../../../server/release-mode';
import {errorEnvelope,CloudError} from '../../../../../../agent-server/dist/errors.js';
import {byteResponse} from '../../../../../../agent-server/dist/documents/content.js';
import {data} from '../../../../../../agent-server/dist/execution/contracts.js';
import {isDatabaseUuid} from '../../../../../../agent-server/dist/persistence/postgres.js';
import type {Command,Changes} from '../../../../../../agent-server/dist/proposals/service.js';
export const dynamic='force-dynamic';
type Context={params:Promise<{path:string[]}>};
async function handle(request:Request,context:Context){
 const requestId=crypto.randomUUID();
 try{
  if(!['GET','HEAD','POST','PUT','PATCH'].includes(request.method))throw new CloudError('CONTRACT_INVALID');
  const canWrite = businessWritesAllowed();
  if (!canWrite && request.method !== 'GET' && request.method !== 'HEAD') throw new CloudError('BUSINESS_READ_ONLY');
  const {path}=await context.params,u=new URL(request.url),resource=path.join('/'),host=runtime();
  if(path[0]==='document-events'&&path.length===2){
   if(request.method!=='POST'||!host.office)throw new CloudError('FORBIDDEN');const reader=request.body?.getReader();if(!reader)throw new CloudError('CONTRACT_INVALID');const chunks:Uint8Array[]=[];let size=0;
   try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>65536){await reader.cancel();throw new CloudError('CONTRACT_INVALID');}chunks.push(next.value);}}finally{reader.releaseLock();}
   const raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
   return NextResponse.json(await host.office.receive(path[1]!,raw,{signature:request.headers.get('x-vxture-signature'),event:request.headers.get('x-vxture-event'),delivery:request.headers.get('x-vxture-delivery')},request.signal),{headers:{'cache-control':'private, no-store'}});
  }
  if(!['GET','HEAD'].includes(request.method))sameOrigin(request);
  if(['GET','HEAD'].includes(request.method)&&path[0]==='editor-content'&&path.length===2){
   if(!host.office)throw new CloudError('DEPENDENCY_UNAVAILABLE');const file=await host.office.content(path[1]!);const r=byteResponse(file.bytes,file.headers,{range:request.headers.get('range'),ifRange:request.headers.get('if-range'),head:request.method==='HEAD'});return new Response(r.body as BodyInit|null,{status:r.status,headers:r.headers});
  }
  const session=await host.resolve(request).catch((error:unknown)=>{
   if(error instanceof CloudError&&error.code==='AUTH_EXPIRED'&&request.method==='GET'&&
     request.headers.get('sec-fetch-mode')==='navigate'&&request.headers.get('sec-fetch-dest')==='document'&&
     path.length===8&&path[0]==='projects'&&path[2]==='versions'&&path[4]==='delivery'&&path[6]==='downloads'&&
     isDatabaseUuid(path[1])&&isDatabaseUuid(path[3])&&isDatabaseUuid(path[5])&&['md','docx','pdf'].includes(path[7]!)){
    const version='/projects/'+path[1]+'/versions/'+path[3];
    const headers={'cache-control':'private, no-store'};
    // If a new session still cannot be resolved after the callback, return to the version's login screen.
    if(u.searchParams.get('loginRetry')==='1')return NextResponse.redirect(new URL(version+'/export',appOrigin()),{status:303,headers});
    const login=new URL('/auth/login',appOrigin());
    login.searchParams.set('returnTo','/api/jadera/'+resource+'?loginRetry=1');
    return NextResponse.redirect(login,{status:303,headers});
   }
   throw error;
  });
  if(session instanceof Response)return session;
  const {scope,service,files,documents}=session;
  const json=(value:unknown)=>NextResponse.json(value,{headers:{'cache-control':'private, no-store'}});
  const fileContext={...(u.searchParams.has('projectId')?{projectId:u.searchParams.get('projectId')!}:{}),...(u.searchParams.has('versionId')?{versionId:u.searchParams.get('versionId')!}:{}),...(u.searchParams.has('draftKey')?{draftKey:u.searchParams.get('draftKey')!}:{}),...(u.searchParams.has('historyItemId')?{historyItemId:u.searchParams.get('historyItemId')!}:{})};
  if(['GET','HEAD'].includes(request.method)){
   if(path[0]==='history'&&path.length===1)return json(await session.history.list(scope,{...(u.searchParams.has('projectId')?{projectId:u.searchParams.get('projectId')!}:{}),...(u.searchParams.has('container')?{container:u.searchParams.get('container')!}:{}),...(u.searchParams.has('category')?{category:u.searchParams.get('category')!}:{}),...(u.searchParams.has('search')?{search:u.searchParams.get('search')!}:{}),limit:Number(u.searchParams.get('limit')??30),offset:Number(u.searchParams.get('offset')??0)}));
   if(path[0]==='history'&&path.length===2)return json(await session.history.read(scope,path[1]!));
   if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='content'&&path.length===5){
    if(!host.contentEnabled())return json({available:false});
    const workflow=host.content(session.credentialRef),view=await workflow.read(path[1]!,path[3]!,canWrite&&request.method==='GET');
    if(view.backgroundWork)await host.wakeContent(session.credentialRef);
    return json(view);
   }
   if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='delivery'){
    const w=await host.delivery(session.credentialRef),pid=path[1]!,vid=path[3]!;
    if(path.length===5)return json({...await w.read(pid,vid),markdownOnly:process.env.JADERA_CLOUD_DELIVERY_PROFILE==='markdown-mvp'});
    if(path[5]==='preview'&&path.length===6)return json(await w.service.preview(scope,pid,vid,(u.searchParams.get('mode')??'draft') as 'draft'|'candidate',(u.searchParams.get('format')??'docx') as 'md'|'docx'));
    if(path.length===8&&path[6]==='downloads'&&['md','docx','pdf'].includes(path[7]!)){const f=await w.service.download(scope,pid,vid,path[5]!,path[7] as 'md'|'docx'|'pdf'),r=byteResponse(f.bytes,f.headers,{range:request.headers.get('range'),ifRange:request.headers.get('if-range'),head:request.method==='HEAD'});return new Response(r.body as BodyInit|null,{status:r.status,headers:r.headers});}
    throw new CloudError('PROJECT_NOT_FOUND');
   }
   if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='writing'&&[5,6].includes(path.length)){
    const reader=host.writingReader,pid=path[1]!,vid=path[3]!;
    if(path.length===5)return json(await reader.read(scope,pid,vid));
    if(path[5]==='candidate')return json(await reader.candidate(scope,pid,vid,u.searchParams.get('candidateId')??''));
    if(path[5]==='history')return json(await reader.history(scope,pid,vid,u.searchParams.get('chapterId')??''));
    if(path[5]==='handoff')return json(await reader.exportHandoff(scope,pid,vid));
    throw new CloudError('PROJECT_NOT_FOUND');
   }
   if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='workflow'&&[5,6].includes(path.length)){
    const reader=host.tenderReader,pid=path[1]!,vid=path[3]!;
    if(path.length===5)return json(await reader.read(scope,pid,vid));
    if(path[5]==='handoff')return json(await reader.handoff(scope,pid,vid));
    if(path[5]==='history')return json(await reader.history(scope,pid,vid,u.searchParams.get('kind')??'',u.searchParams.get('revision')??''));
    throw new CloudError('PROJECT_NOT_FOUND');
   }
   if(path[0]==='editor-sessions'&&path.length===2){if(!host.office)throw new CloudError('DEPENDENCY_UNAVAILABLE');return json(await host.office.read(scope,path[1]!));}
   if(resource==='bootstrap')return json({minimalWorkflow:process.env.JADERA_CLOUD_DELIVERY_PROFILE==='markdown-mvp',profile:session.profile,members:await service.members(scope),canWrite:canWrite&&scope.allowedActions.includes('project.write'),canApprove:canWrite&&scope.allowedActions.includes('document.approve')});
   if(resource==='setup-draft')return json(await service.draft(scope,u.searchParams.get('key')??'creation'));
   if(resource==='projects')return json(await service.list(scope,Number(u.searchParams.get('limit')??50),Number(u.searchParams.get('offset')??0)));
   if(path[0]==='projects'&&path[2]==='overview'&&path.length===3)return json(await service.overview(scope,path[1]!));
   if(path[0]==='files'&&path[2]==='meta'&&path.length===3)return json(await documents.meta(scope,path[1]!,fileContext));
   if(path[0]==='files'&&path[2]==='content'&&path.length===3){
    const file=await documents.content(scope,path[1]!,fileContext);const r=byteResponse(file.bytes,file.headers,{range:request.headers.get('range'),ifRange:request.headers.get('if-range'),head:request.method==='HEAD'});return new Response(r.body as BodyInit|null,{status:r.status,headers:r.headers});
   }
   if(path[0]==='files'&&path.length===2){
    const file=await documents.download(scope,path[1]!,fileContext);
    const iterator=file.content[Symbol.asyncIterator]();const stream=new ReadableStream({async pull(controller){try{const next=await iterator.next();if(next.done)controller.close();else controller.enqueue(next.value);}catch(e){controller.error(e);}},async cancel(){await iterator.return?.();}});
    return new Response(stream,{headers:file.headers});
   }
   throw new CloudError('PROJECT_NOT_FOUND');
  }
  if(request.method==='PUT'&&path[0]==='uploads'&&path.length===2){
   const stream=request.body;if(!stream)throw new CloudError('CONTRACT_INVALID');
   async function* content(){const reader=stream!.getReader();try{for(;;){const chunk=await reader.read();if(chunk.done)break;yield chunk.value;}}finally{reader.releaseLock();}}
   return json(await files.upload(scope,path[1]!,content()));
  }
  const reader=request.body?.getReader();if(!reader)throw new CloudError('CONTRACT_INVALID');const chunks:Uint8Array[]=[];let length=0;
  try{for(;;){const next=await reader.read();if(next.done)break;length+=next.value.length;if(length>(path[0]==='assets'?3*1024*1024:65536)){await reader.cancel();throw new CloudError('CONTRACT_INVALID');}chunks.push(next.value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  let raw;try{raw=data(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),path[0]==='assets'?3*1024*1024:65536);}catch{throw new CloudError('CONTRACT_INVALID');}
  if(resource==='setup-draft'&&request.method==='PUT')return json(await service.saveDraft(scope,raw.value,String(raw.expectedRevision),String(raw.key??'creation')));
  if(request.method!=='POST')throw new CloudError('CONTRACT_INVALID');
  if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='content'&&path.length===6){
   const workflow=await host.content(session.credentialRef),pid=path[1]!,vid=path[3]!;
   const result=path[5]==='start'?await workflow.start(pid,vid,raw):path[5]==='refresh'?await workflow.refresh(pid,vid,raw):path[5]==='control'?await workflow.control(pid,vid,raw):null;
   if(!result)throw new CloudError('CONTRACT_INVALID');await host.wakeContent(session.credentialRef);return json(result);
  }
  if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='delivery'){
   const w=await host.delivery(session.credentialRef),pid=path[1]!,vid=path[3]!;let result;
   if(path.length===6&&path[5]==='start'){
    const formats=data(raw.payload).formats;
    if(process.env.JADERA_CLOUD_DELIVERY_PROFILE==='markdown-mvp'&&
       (!Array.isArray(formats)||formats.length!==1||formats[0]!=='md'))throw new CloudError('DELIVERY_NOT_READY');
    result=await w.start(pid,vid,raw);
   }
   else if(path.length===6&&path[5]==='control')result=await w.control(pid,vid,raw);
   else if(path.length===7&&path[6]==='approve')return json(await w.service.approve(scope,pid,vid,path[5]!,raw));
   else throw new CloudError('CONTRACT_INVALID');await host.wakeDelivery(session.credentialRef);return json(result);
  }
  if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='writing'&&path.length===6){
   const workflow=await host.writing(session.credentialRef),pid=path[1]!,vid=path[3]!,action=path[5];let result;
   if(action==='start'||action==='manual')result=await workflow.start(pid,vid,raw,action==='manual');
   else if(action==='control')result=await workflow.control(pid,vid,raw);
   else if(action==='adopt')result=await workflow.adopt(pid,vid,raw);
   else if(action==='save')result=await workflow.service.save(scope,pid,vid,raw);
   else if(action==='draft')result=await workflow.service.draft(scope,pid,vid,raw);
   else if(action==='lock')result=await workflow.service.lock(scope,pid,vid,raw);
   else if(action==='fact')result=await workflow.service.fact(scope,pid,vid,raw);
   else if(action==='disposition')result=await workflow.service.disposition(scope,pid,vid,raw);
   else throw new CloudError('CONTRACT_INVALID');
   if(['start','control','adopt'].includes(action!))await host.wakeTender(session.credentialRef);
   if((action==='fact'||action==='control'&&raw.operation==='retrySelected')&&host.contentEnabled())await host.wakeContent(session.credentialRef);return json(result);
  }
  if(path[0]==='projects'&&path[2]==='versions'&&path[4]==='workflow'&&path.length===6){
   const workflow=await host.tender(session.credentialRef),pid=path[1]!,vid=path[3]!;
   let result;
   if(path[5]==='start')result=await workflow.start(pid,vid,data(raw.policy),String(raw.expectedRevision));
   else if(path[5]==='decision')result=await workflow.service.decide(scope,pid,vid,raw);
   else if(path[5]==='requirement')result=await workflow.service.editRequirement(scope,pid,vid,raw);
   else if(path[5]==='relation')result=await workflow.service.relate(scope,pid,vid,raw);
   else if(path[5]==='planning')result=await workflow.service.editPlanning(scope,pid,vid,raw);
   else if(path[5]==='control')result=await workflow.control(pid,vid,raw);
   else throw new CloudError('CONTRACT_INVALID');
   await host.wakeTender(session.credentialRef);if((path[5]==='decision'||path[5]==='control'&&raw.operation==='retrySelected')&&host.contentEnabled())await host.wakeContent(session.credentialRef);return json(result);
  }
  if(path[0]==='files'&&path[2]==='editor-sessions'&&path.length===3){if(!host.office)throw new CloudError('DEPENDENCY_UNAVAILABLE');if(typeof raw.idempotencyKey!=='string')throw new CloudError('CONTRACT_INVALID');return json(await host.office.create(scope,session.credentialRef,path[1]!,fileContext,String(raw.mode) as 'view'|'edit',raw.idempotencyKey));}
  if(path[0]==='editor-sessions'&&path.length===3){
   if(!host.office)throw new CloudError('DEPENDENCY_UNAVAILABLE');
   if(path[2]==='renew')return json(await host.office.renew(scope,path[1]!));
   if(path[2]==='close')return json(await host.office.close(scope,path[1]!));
   if(path[2]==='revoke')return json(await host.office.revoke(scope,path[1]!));
   if(path[2]==='resume')return json(await host.office.resume(scope,path[1]!,session.credentialRef));
  }
  if(path[0]==='files'&&path[2]==='delivery-copy'&&path.length===3)return json(await documents.copyDelivery(scope,path[1]!,fileContext,String(raw.idempotencyKey)));
  if(path[0]==='files'&&path[2]==='register'&&path.length===3)return json(await documents.register(scope,path[1]!,fileContext));
  if(path[0]==='assets'&&path[2]==='revisions'&&path.length===3)return json(await documents.saveText(scope,path[1]!,fileContext,raw as unknown as Parameters<typeof documents.saveText>[3]));
  if(resource==='setup-draft/abandon')return json(await service.abandonDraft(scope,String(raw.expectedRevision),String(raw.key??'creation')));
  if(resource==='uploads'&&request.method==='POST')return json(await files.prepare(scope,raw as unknown as Parameters<typeof files.prepare>[1]));
  if(path[0]==='uploads'&&path[2]==='confirm'&&path.length===3)return json(await files.confirm(scope,path[1]!));
  if(resource==='projects'&&request.method==='POST')return json(await service.create(scope,raw as unknown as Command));
  if(path[0]==='projects'&&path[2]==='versions'&&path.length===3)return json(await service.newVersion(scope,{...raw,payload:{...data(raw.payload),projectId:path[1]}} as unknown as Command));
  if(path[0]==='projects'&&path[2]==='sources'&&path.length===3)return json(await service.addSource(scope,{...raw,payload:{...data(raw.payload),projectId:path[1]}} as unknown as Command));
  if(path[0]==='projects'&&path[2]==='changes'&&path[3]==='preview'&&path.length===4)return json(await service.preview(scope,{...raw,projectId:path[1]} as unknown as Changes));
  if(path[0]==='projects'&&path[2]==='changes'&&path[3]==='commit'&&path.length===4){
   const change=data(data(data(raw.payload).preview).change);if(change.projectId!==path[1])throw new CloudError('SCOPE_MISMATCH');return json(await service.commit(scope,raw as unknown as Command));
  }
  throw new CloudError('PROJECT_NOT_FOUND');
 }catch(error){if(!(error instanceof CloudError)){const frames=error instanceof Error?error.stack?.match(/(?:agent-server|[.]next[\\/]server)[\\/][^()\s]+:\d+:\d+/g)?.slice(0,5):[];console.error('JADERA_ROUTE_INTERNAL',requestId,error instanceof TypeError?'TypeError':'Unexpected',frames??[]);}const status=error instanceof CloudError?error.status:503;return NextResponse.json(errorEnvelope(error,requestId),{status,headers:{'cache-control':'private, no-store'}});}
}
export const GET=handle,HEAD=handle,POST=handle,PUT=handle,PATCH=handle;
