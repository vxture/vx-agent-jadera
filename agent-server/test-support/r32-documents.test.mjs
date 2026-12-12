import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {r31Environment,cmd,actions} from './r31-fixtures.mjs';
import {createDocumentService} from '../dist/documents/service.js';
import {byteResponse} from '../dist/documents/content.js';
import {scope,scoped} from './database-fixtures.mjs';
const code=c=>e=>e?.code===c;
test('R3.2 actual PG/OSS document authorization, immutable revisions and replay', {timeout:120000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());
 const f=await env.fixture(),s=f.scope,docs=createDocumentService(f.persistence,f.files),value=await f.setup();value.files.push(await f.upload('# 内部材料\n原始内容','企业资料.md','asset'));
 const p=await f.start(value),ctx={projectId:p.projectId,versionId:p.versionId},fileId=value.files[1].fileVersionId;
 await t.test('external source readonly and guessed context rejected before OSS',async()=>{
  assert.equal((await docs.meta(s,value.files[0].fileVersionId,ctx)).editable,false);
  await assert.rejects(docs.register(s,value.files[0].fileVersionId,ctx),code('DOCUMENT_READ_ONLY'));
  await assert.rejects(docs.content(s,fileId,{projectId:randomUUID()}),code('FILE_NOT_FOUND'));
  for(const key of ['tenantId','workspaceId','productId'])await assert.rejects(docs.meta(await scope({...f.binding,[key]:randomUUID()},{allowedActions:actions}),fileId,ctx),code('FILE_NOT_FOUND'));
 });
 const binding=await docs.register(s,fileId,ctx);
 await t.test('registration creates one family without changing adoption or input bytes',async()=>{
  assert.equal((await docs.register(s,fileId,ctx)).asset_id,binding.asset_id);
  const m=await docs.meta(s,fileId,ctx);assert.equal(m.editable,true);assert.equal(m.assetRevision,'1');
  const actual=await docs.content(s,fileId,ctx);assert.equal(Buffer.from(actual.bytes).toString(),'# 内部材料\n原始内容');
  const head=byteResponse(actual.bytes,actual.headers,{head:true});assert.equal(head.body,null);assert.equal(head.status,200);
  const partial=byteResponse(actual.bytes,actual.headers,{range:'bytes=0-4'});assert.equal(partial.status,206);assert.deepEqual(partial.body,actual.bytes.subarray(0,5));
  assert.equal(byteResponse(actual.bytes,actual.headers,{range:'bytes=-5'}).body.length,5);
  for(const range of ['bytes=1-2,4-5','bytes=9999-','bytes=4-1','bytes=-0','wrong'])assert.equal(byteResponse(actual.bytes,actual.headers,{range}).status,416);
  assert.equal(byteResponse(actual.bytes,actual.headers,{range:'bytes=0-1',ifRange:'"other"'}).status,200);
 });
 const request={baseFileVersionId:fileId,expectedRevision:'1',idempotencyKey:randomUUID(),text:'# 新修订\n我的修改'};
 const saved=await docs.saveText(s,binding.asset_id,ctx,request);
 await t.test('CAS saves new bytes; replay stable; original version pins never move',async()=>{
  assert.equal(saved.status,'succeeded');assert.notEqual(saved.fileVersionId,fileId);
  assert.deepEqual(await docs.saveText(s,binding.asset_id,ctx,request),saved);
  await assert.rejects(docs.saveText(s,binding.asset_id,ctx,{...request,text:'changed payload'}),code('REVISION_CONFLICT'));
  assert.equal((await docs.meta(s,fileId,ctx)).editable,false);
  assert.equal(Buffer.from((await docs.content(s,saved.fileVersionId,ctx)).bytes).toString(),request.text);
  assert.equal((await f.service.overview(s,p.projectId)).versions[0].configuration.files[1].fileVersionId,fileId);
  assert.equal(Buffer.from((await docs.content(s,fileId,ctx)).bytes).toString(),'# 内部材料\n原始内容');
 });
 await t.test('two independent services race with one CAS and preserve conflict candidate',async()=>{
  const d2=createDocumentService(f.persistence,f.files),m=await docs.meta(s,saved.fileVersionId,ctx);
  const base={baseFileVersionId:saved.fileVersionId,expectedRevision:m.assetRevision};
  const results=await Promise.allSettled([docs.saveText(s,binding.asset_id,ctx,{...base,idempotencyKey:randomUUID(),text:'left'}),d2.saveText(s,binding.asset_id,ctx,{...base,idempotencyKey:randomUUID(),text:'right'})]);
  assert.equal(results.filter(x=>x.status==='fulfilled'&&x.value.status==='succeeded').length,1);
  const candidate=results.find(x=>x.status==='fulfilled'&&x.value.status==='conflict');
  if(candidate){assert(['left','right'].includes(Buffer.from((await docs.content(s,candidate.value.fileVersionId,ctx)).bytes).toString()));assert.equal((await docs.meta(s,candidate.value.fileVersionId,ctx)).editable,false);}
  else assert(results.some(x=>x.status==='rejected'&&['DOCUMENT_READ_ONLY','REVISION_CONFLICT'].includes(x.reason.code)));
 });
 await t.test('confirmed candidate recovers after process boundary before CAS without new upload',async()=>{
  const m=await docs.meta(s,saved.fileVersionId,ctx),current=m.currentFileVersionId,meta=await docs.meta(s,current,ctx);let stop=true;
  const broken=createDocumentService(f.persistence,f.files,{boundary:async()=>{if(stop)throw Error('process boundary');}}),req={baseFileVersionId:current,expectedRevision:meta.assetRevision,idempotencyKey:randomUUID(),text:'recovered'};
  await assert.rejects(broken.saveText(s,binding.asset_id,ctx,req));stop=false;
  const result=await docs.saveText(s,binding.asset_id,ctx,req);assert.equal(result.status,'succeeded');assert.equal(Buffer.from((await docs.content(s,result.fileVersionId,ctx)).bytes).toString(),'recovered');
 });
 await t.test('private draft actor and atomic project binding transfer',async()=>{
  const key=randomUUID(),draft=await f.setup();draft.files.push(await f.upload('draft text','draft.txt','asset'));
  const d=await f.service.saveDraft(s,draft,'0',key),dc={draftKey:key},id=draft.files[1].fileVersionId;
  const b=await docs.register(s,id,dc);await assert.rejects(docs.content(await f.other(),id,dc),code('FILE_NOT_FOUND'));
  const project=await f.service.create(s,cmd({configuration:draft,draftKey:key},d.revision));
  assert.equal((await docs.meta(s,id,{projectId:project.projectId,versionId:project.versionId})).assetId,b.asset_id);
  await assert.rejects(docs.register(s,id,dc),code('DOCUMENT_READ_ONLY'));
 });
 await t.test('readonly user cannot write and archive blocks existing internal asset',async()=>{
  const reader=await scope(f.binding,{allowedActions:['project.read','file.read','document.view']});
  assert.equal((await docs.meta(reader,fileId,ctx)).editable,false);await assert.rejects(docs.register(reader,fileId,ctx),code('FORBIDDEN'));
  await scoped(env.admin,f.binding,()=>env.admin.query("UPDATE proposal.projects SET status='archived',revision=revision+1 WHERE id=$1",[p.projectId]));
  const m=await docs.meta(s,fileId,ctx);assert.equal(m.editable,false);
 });
 await t.test('authorized 64MiB legacy source stays bounded and Range creates no second body',async()=>{
  const project=await f.start(),bytes=Buffer.alloc(64*1024*1024,65),before=process.memoryUsage().rss;
  const source=await f.upload(bytes,'large-source.txt','attachment'),overview=await f.service.overview(s,project.projectId);
  await f.service.addSource(s,cmd({projectId:project.projectId,source},overview.project.rev));
  const file=await docs.content(s,source.fileVersionId,{projectId:project.projectId});
  assert.equal((await docs.meta(s,source.fileVersionId,{projectId:project.projectId})).readable,false);assert.equal(file.bytes.length,bytes.length);assert.equal(file.sha256,createHash('sha256').update(bytes).digest('hex'));
  const response=byteResponse(file.bytes,file.headers,{range:'bytes=1024-2047'});assert.equal(response.status,206);assert.equal(response.body.length,1024);assert.equal(response.body.buffer,file.bytes.buffer);
  const rssDelta=process.memoryUsage().rss-before;assert(rssDelta<512*1024*1024,'Bounded request exceeded 512MiB RSS delta');
  console.log(JSON.stringify({case:'J32-04',bytes:bytes.length,rssDelta,rangeSharesVerifiedBuffer:true}));
 });
});
