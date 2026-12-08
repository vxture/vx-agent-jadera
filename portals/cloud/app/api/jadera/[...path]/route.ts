import {NextResponse} from 'next/server';
import {runtime,sameOrigin} from '../../../../server/runtime';
import {errorEnvelope,CloudError} from '../../../../../../agent-server/dist/errors.js';
import {data} from '../../../../../../agent-server/dist/execution/contracts.js';
import type {Command,Changes} from '../../../../../../agent-server/dist/proposals/service.js';
export const dynamic='force-dynamic';
type Context={params:Promise<{path:string[]}>};
async function handle(request:Request,context:Context){
 const requestId=crypto.randomUUID();
 try{
  if(!['GET','POST','PUT','PATCH'].includes(request.method))throw new CloudError('CONTRACT_INVALID');
  if(request.method!=='GET')sameOrigin(request);
  const session=await runtime().resolve(request),{scope,service,files}=session,{path}=await context.params,u=new URL(request.url),resource=path.join('/');
  const json=(value:unknown)=>NextResponse.json(value,{headers:{'cache-control':'private, no-store'}});
  if(request.method==='GET'){
   if(resource==='bootstrap')return json({profile:session.profile,members:await service.members(scope),canWrite:scope.allowedActions.includes('project.write')});
   if(resource==='setup-draft')return json(await service.draft(scope,u.searchParams.get('key')??'creation'));
   if(resource==='projects')return json(await service.list(scope,Number(u.searchParams.get('limit')??50),Number(u.searchParams.get('offset')??0)));
   if(path[0]==='projects'&&path[2]==='overview'&&path.length===3)return json(await service.overview(scope,path[1]!));
   if(path[0]==='files'&&path.length===2){
    const file=await service.readFile(scope,path[1]!,{...(u.searchParams.has('projectId')?{projectId:u.searchParams.get('projectId')!}:{}),...(u.searchParams.has('draftKey')?{draftKey:u.searchParams.get('draftKey')!}:{})});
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
  try{for(;;){const next=await reader.read();if(next.done)break;length+=next.value.length;if(length>65536){await reader.cancel();throw new CloudError('CONTRACT_INVALID');}chunks.push(next.value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  let raw;try{raw=data(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));}catch{throw new CloudError('CONTRACT_INVALID');}
  if(resource==='setup-draft'&&request.method==='PUT')return json(await service.saveDraft(scope,raw.value,String(raw.expectedRevision),String(raw.key??'creation')));
  if(request.method!=='POST')throw new CloudError('CONTRACT_INVALID');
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
 }catch(error){const status=error instanceof CloudError?error.status:503;return NextResponse.json(errorEnvelope(error,requestId),{status,headers:{'cache-control':'private, no-store'}});}
}
export const GET=handle,POST=handle,PUT=handle,PATCH=handle;
