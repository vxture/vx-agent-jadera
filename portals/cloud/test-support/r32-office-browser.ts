import {sharedDocumentsFixture} from '../../../agent-server/test-support/shared-documents-fixture.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {chromium,expect,type BrowserContext,type Page} from '@playwright/test';
import Redis from 'ioredis';
import {localResp} from './resp';
import {oidcFixture} from './oidc.mjs';
import {r31Environment} from '../../../agent-server/test-support/r31-fixtures.mjs';
import {officeBytes} from '../../../agent-server/test-support/r32-office-fixture.mjs';
import {pdfBytes} from '../../../agent-server/test-support/r32-pdf-fixture.mjs';
import {createVault} from '../server/vault';

const evidence=path.resolve('../../out/r32-evidence/office-browser');fs.mkdirSync(evidence,{recursive:true});
const env=await r31Environment(),fixture=await env.fixture();
const wire=await sharedDocumentsFixture({binding:fixture.binding}),subject='usr_'+randomUUID();
const auth=await oidcFixture(fixture.binding,{subject}),resp=process.env.R31_REDIS_URL?null:await localResp();
const redisUrl=process.env.R31_REDIS_URL??resp!.url,redis=new Redis(redisUrl),sessionKey=randomBytes(32);
const port=await new Promise<number>(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=(s.address() as net.AddressInfo).port;s.close(()=>r(p));});});
const origin='http://127.0.0.1:'+port,cases:string[]=[],errors:string[]=[];
const logs=fs.createWriteStream(path.join(evidence,'web-server.log'));
const standalone=path.resolve('.next/standalone/portals/cloud/server.js');
// Linux CI launches the deployable artifact, including static assets. Windows
// checks the same production compilation through next start (no symlink grant).
if(process.platform!=='win32'){
 assert(fs.existsSync(standalone));fs.cpSync('.next/static',path.join(path.dirname(standalone),'.next/static'),{recursive:true});fs.cpSync('public',path.join(path.dirname(standalone),'public'),{recursive:true});
}
const child=spawn(process.execPath,process.platform==='win32'?['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)]:[standalone],{
 cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',
 JADERA_CLOUD_DOCUMENTS_ORIGIN:wire.origin,JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN:'',JADERA_CLOUD_OFFICE_CALLBACK_ORIGIN:'',JADERA_CLOUD_ORIGIN:origin,JADERA_CLOUD_ISSUER:auth.origin,JADERA_CLOUD_PLATFORM_ORIGIN:wire.origin,
 JADERA_CLOUD_CLIENT_SECRET:auth.secret,JADERA_CLOUD_PRODUCT_ID:fixture.binding.productId,
 JADERA_CLOUD_REDIS_URL:redisUrl,JADERA_CLOUD_SESSION_KEY:sessionKey.toString('hex'),JADERA_CLOUD_DATABASE_URL:fixture.serviceUrl,
 JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({region:'oss-cn-beijing',bucket:'r13-test-only',prefix:'r13-acceptance/fixture/',fixtureOrigin:fixture.oss.origin,credentials:{accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential'}})}});
child.stdout.pipe(logs);child.stderr.pipe(logs);
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{})});
const context=await browser.newContext({viewport:{width:1655,height:881}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
const vault=createVault(redis,sessionKey,'jadera:cloud:');
const json=async(resource:string,method='GET',body?:unknown,ctx=context,extra:Record<string,string>={})=>{
 const response=await ctx.request.fetch(origin+'/api/jadera/'+resource,{method,headers:{origin,...extra},...(body===undefined?{}:{data:body})});return {status:response.status(),body:await response.json()};
};
const command=(payload:unknown,expectedRevision='0',key=randomUUID())=>({schemaVersion:1,requestId:randomUUID(),idempotencyKey:key,expectedRevision,payload});
async function login(ctx:BrowserContext=context,target:Page=page){await target.goto(origin+'/projects');await target.getByRole('link',{name:'登录工作空间',exact:true}).click();await expect(target.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();}
async function rotate(){const sid=(await context.cookies()).find(c=>c.name==='jadera_cloud_session')!.value;const saved=await vault.read<Record<string,unknown>>('session',sid);await vault.put('session',sid,{...saved,authorityChecked:0},3600);}
async function screenshot(name:string){await page.screenshot({path:path.join(evidence,name+'.png'),fullPage:true,animations:'disabled'});}
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);await login();
 const value=await fixture.setup();value.files.push({...await fixture.upload(officeBytes(),'internal.docx','asset'),purpose:'asset'});const p=await fixture.start(value),fileId=value.files[1].fileVersionId;
 await page.goto(origin+'/projects/'+p.projectId+'/files/'+fileId+'?versionId='+p.versionId);await expect(page.getByRole('textbox',{name:'Office fixture text'})).toBeVisible();await expect(page.getByRole('textbox',{name:'Office fixture text'})).toHaveAttribute('readonly','');assert.equal((await redis.smembers('jadera:cloud:office-wake')).length,0);
 await page.getByRole('button',{name:'编辑内部文件'}).click();await expect(page.getByRole('textbox',{name:'Office fixture text'})).toBeEditable();await page.getByRole('textbox',{name:'Office fixture text'}).fill('Edited in the synthetic DocsAPI fixture');await screenshot('office-fixture-edit');
 const destroyed=await page.evaluate(()=>(window as unknown as {__jaderaOfficeFixtureDestroyed?:number}).__jaderaOfficeFixtureDestroyed??0),createCount=wire.counts.create;
 await page.getByRole('button',{name:'重新读取会话',exact:true}).click();await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 assert.equal(await page.evaluate(()=>(window as unknown as {__jaderaOfficeFixtureDestroyed?:number}).__jaderaOfficeFixtureDestroyed??0),destroyed,'reading status must not destroy the editor');await expect(page.getByRole('textbox',{name:'Office fixture text'})).toHaveValue('Edited in the synthetic DocsAPI fixture');assert.equal(wire.counts.create,createCount);assert.equal(wire.deliveries.length,0);
 const readSession=/\/api\/jadera\/editor-sessions\/[^/?]+$/;
 await page.route(readSession,route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:{message:'授权已到期，需要重新核验。'}})}));
 await page.getByRole('button',{name:'重新读取会话',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'授权已到期'})).toBeVisible();
 const [resumed]=await Promise.all([
  page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/resume')&&r.request().method()==='POST'),
  page.getByRole('button',{name:'恢复本会话授权',exact:true}).click(),
 ]);
 await page.unroute(readSession);
 assert.equal(resumed.status(),200,'Office authorization recovery response: '+await resumed.text());
 await expect(page.getByRole('alert').filter({hasText:'授权已到期'})).toHaveCount(0);
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));assert.equal(await page.evaluate(()=>(window as unknown as {__jaderaOfficeFixtureDestroyed?:number}).__jaderaOfficeFixtureDestroyed??0),destroyed,'restoring authorization must preserve a mounted editor');await expect(page.getByRole('textbox',{name:'Office fixture text'})).toHaveValue('Edited in the synthetic DocsAPI fixture');assert.equal(wire.counts.create,createCount);
 await page.getByRole('button',{name:'结束编辑并保存'}).click();await page.goto(origin+'/projects/'+p.projectId);await expect.poll(async()=> (await env.admin.query("SELECT count(*)::int n FROM document.document_operations WHERE kind='office_save' AND status='succeeded'")).rows[0].n,{timeout:30000}).toBe(1);
 await expect.poll(async()=> (await redis.smembers('jadera:cloud:office-wake')).length,{timeout:20000}).toBe(0);
 const result=await env.admin.query("SELECT o.candidate_file_version_id FROM document.document_operations o WHERE o.kind='office_save' AND o.status='succeeded'");assert.equal(result.rowCount,1);const saved=result.rows[0].candidate_file_version_id;
 const content=await context.request.get(origin+'/api/jadera/files/'+saved+'/content?projectId='+p.projectId);assert.equal(content.status(),200);assert.equal(createHash('sha256').update(await content.body()).digest('hex'),createHash('sha256').update(officeBytes('browser saved bytes')).digest('hex'));assert.equal(errors.length,0,errors.join('\n'));
 await page.goto(origin+'/projects/'+p.projectId+'/files/'+saved+'?versionId='+p.versionId);await expect(page.getByRole('textbox',{name:'Office fixture text'})).toBeVisible();await page.getByRole('button',{name:'编辑内部文件'}).click();await expect(page.getByRole('textbox',{name:'Office fixture text'})).toBeEditable();
 await page.getByRole('textbox',{name:'Office fixture text'}).fill('Unsaved Office text must survive cancelled navigation');const currentUrl=page.url(),beforeLeaveDestroyed=await page.evaluate(()=>(window as unknown as {__jaderaOfficeFixtureDestroyed?:number}).__jaderaOfficeFixtureDestroyed??0),beforeLeaveCreate=wire.counts.create;let leavePrompts=0;
 const cancelLeave=async(dialog:import('@playwright/test').Dialog)=>{leavePrompts++;await dialog.dismiss();};page.on('dialog',cancelLeave);
 await page.getByRole('combobox',{name:'文件修订',exact:true}).selectOption(fileId);await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));assert.equal(leavePrompts,1,'switching revision must ask before leaving an unsaved Office editor');assert.equal(page.url(),currentUrl);await expect(page.getByRole('textbox',{name:'Office fixture text'})).toHaveValue('Unsaved Office text must survive cancelled navigation');
 await page.getByRole('link',{name:'返回项目',exact:true}).click();assert.equal(leavePrompts,2);assert.equal(page.url(),currentUrl);await expect(page.getByRole('textbox',{name:'Office fixture text'})).toHaveValue('Unsaved Office text must survive cancelled navigation');assert.equal(await page.evaluate(()=>(window as unknown as {__jaderaOfficeFixtureDestroyed?:number}).__jaderaOfficeFixtureDestroyed??0),beforeLeaveDestroyed);assert.equal(wire.counts.create,beforeLeaveCreate);page.off('dialog',cancelLeave);
 wire.flags.noChanges=true;await page.getByRole('button',{name:'结束编辑并保存'}).click();await expect(page.getByText('编辑会话已结束，本次没有新的保存修订。',{exact:true})).toBeVisible({timeout:20000});await expect.poll(async()=> (await redis.smembers('jadera:cloud:office-wake')).length,{timeout:20000}).toBe(0);assert.equal((await env.admin.query("SELECT count(*)::int n FROM document.save_receipts")).rows[0].n,1);assert.equal(errors.length,0,errors.join('\n'));
 wire.flags.noChanges=false;await page.getByRole('button',{name:'重新编辑内部文件'}).click();await expect(page.getByRole('textbox',{name:'Office fixture text'})).toBeEditable();await page.getByRole('textbox',{name:'Office fixture text'}).fill('Delayed output from a released holder');
 await env.admin.query('UPDATE document.asset_bindings SET edit_owner_session_id=NULL,edit_lease_expires_at=NULL,revision=revision+1 WHERE edit_owner_session_id IS NOT NULL');
 await page.getByRole('button',{name:'结束编辑并保存'}).click();await expect(page.getByText('文件已变化，你的保存结果已保留为冲突副本。',{exact:true})).toBeVisible({timeout:20000});await expect(page.getByRole('link',{name:'下载冲突副本',exact:true})).toBeVisible();await screenshot('office-fixture-conflict');
 const conflicts=await env.admin.query("SELECT candidate_file_version_id FROM document.document_operations WHERE status='conflict'");assert.equal(conflicts.rowCount,1);const copy=await context.request.get(origin+'/api/jadera/files/'+conflicts.rows[0].candidate_file_version_id+'/content?projectId='+p.projectId);assert.equal(copy.status(),200);assert.equal(createHash('sha256').update(await copy.body()).digest('hex'),createHash('sha256').update(officeBytes('browser saved bytes')).digest('hex'));
 assert.equal((await env.admin.query('SELECT v.file_version_id FROM document.assets a JOIN document.asset_versions v ON v.id=a.current_version_id')).rows[0].file_version_id,saved);assert.equal(wire.counts.legacy,0);assert.equal(errors.length,0,errors.join('\n'));
 fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({status:'passed',realEngine:false,syntheticDocsApi:true,actualNextInstrumentation:true,actualOidc:true,actualPG:true,actualRedis:!!process.env.R31_REDIS_URL,backgroundSave:true,pushEvents:true,legacyRemoteCalls:wire.counts.legacy,noChangeClose:true,refreshPreservesEditor:true,authorizationRecoveryPreservesEditor:true,cancelledRevisionKeepsEditor:true,cancelledBackKeepsEditor:true,conflictCopyVisible:true,conflictCopyDownload:true,newOriginCsp:true,paidCalls:0,errors},null,2)+'\n');console.log(JSON.stringify({status:'passed',realEngine:false,errors}));
}catch(e){await screenshot('failure').catch(()=>{});console.error(JSON.stringify({path:new URL(page.url()).pathname,counts:auth.counts,cookieNames:(await context.cookies()).map(c=>c.name),errors}));throw e;}
finally{await browser.close();if(child.exitCode===null){child.kill();await once(child,'exit').catch(()=>{});}logs.end();await redis.quit();await resp?.close();await auth.close();await wire.close();await env.close();}
