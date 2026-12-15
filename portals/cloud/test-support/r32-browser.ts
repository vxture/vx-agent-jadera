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
import {pdfBytes} from '../../../agent-server/test-support/r32-pdf-fixture.mjs';
import {createVault} from '../server/vault';

const evidence=path.resolve('../../out/r32-evidence/browser');fs.mkdirSync(evidence,{recursive:true});
const env=await r31Environment(),fixture=await env.fixture();
const auth=await oidcFixture(fixture.binding),resp=process.env.R31_REDIS_URL?null:await localResp();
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
 JADERA_CLOUD_ORIGIN:origin,JADERA_CLOUD_ISSUER:auth.origin,JADERA_CLOUD_PLATFORM_ORIGIN:auth.origin,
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
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 await login();
 const value=await fixture.setup();value.files.push({...await fixture.upload('# 内部工作材料\n\n| 要求 | 内容 |\n| --- | --- |\n| 质量 | 中文验收 |\n\n<script>window.untrustedExecuted=true</script>\n[危险链接](javascript:alert(1))\n![远端图片](https://untrusted.invalid/tracker.png)','内部材料.md','asset'),purpose:'asset'});
 const project=await fixture.start(value),projectId=project.projectId,versionId=project.versionId,fileId=value.files[1].fileVersionId;
 await page.goto(origin+'/projects/'+projectId);await page.getByRole('link',{name:'Tender-original.md',exact:true}).click();await expect(page.getByRole('region',{name:'文件工作台'})).toBeVisible();await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('synthetic tender');assert.equal(await page.getByRole('button',{name:'保存新修订'}).count(),0);
 const url='/projects/'+projectId+'/files/'+fileId+'?versionId='+versionId;
 await page.goto(origin+url);await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('中文验收');assert.equal(await page.locator('img[src*="untrusted.invalid"]').count(),0);assert.equal(await page.locator('a[href^="javascript:"]').count(),0);assert.equal(await page.evaluate(()=>('untrustedExecuted' in window)),false);
 await page.getByRole('button',{name:'小瑜',exact:true}).click();await expect(page.getByRole('button',{name:'收起小瑜'})).toBeVisible();
 await page.getByRole('button',{name:'源码',exact:true}).click();await page.getByRole('textbox',{name:'编辑文本'}).fill('# 已保存的新修订\n保存验收通过。');await page.getByRole('button',{name:'保存新修订'}).click();await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('保存验收通过');assert(!page.url().includes(fileId));await expect(page.getByRole('button',{name:'收起小瑜'})).toBeVisible();
 const newId=new URL(page.url()).pathname.split('/').at(-1)!;const r=await context.request.get(origin+'/api/jadera/files/'+newId+'/content?projectId='+projectId+'&versionId='+versionId,{headers:{range:'bytes=0-4'}});assert.equal(r.status(),206);assert.equal((await r.body()).length,5);assert(r.headers()['content-range']);
 const head=await context.request.head(origin+'/api/jadera/files/'+newId+'/content?projectId='+projectId);assert.equal(head.status(),200);assert.equal((await head.body()).length,0);
 const invalid=await context.request.get(origin+'/api/jadera/files/'+newId+'/content?projectId='+randomUUID());assert.equal(invalid.status(),404);
 assert.equal((await json('projects/'+projectId+'/overview')).body.versions[0].configuration.files[1].fileVersionId,fileId);
 for(const width of [1655,1046,614]){await page.setViewportSize({width,height:881});if(width===614){await expect(page.getByRole('dialog',{name:'小瑜智能协作'})).toBeVisible();await page.getByRole('button',{name:'收起小瑜'}).click();}await page.getByRole('button',{name:'对照',exact:true}).click();await screenshot('document-'+width);const size=await page.evaluate(()=>({body:document.documentElement.scrollWidth,width:innerWidth,height:document.querySelector('.document-header')?.getBoundingClientRect().height}));assert(size.body<=size.width,JSON.stringify(size));assert.equal(size.height,48);}
 await page.getByRole('button',{name:'专注阅读'}).click();await expect(page.locator('.document-focus')).toBeVisible();await page.getByRole('button',{name:'退出专注'}).click();
 await page.reload();await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('保存验收通过');assert.equal((await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE project_id=$1',[projectId])).rows[0].n,0);

 await page.setViewportSize({width:1655,height:881});await expect(page.getByRole('combobox',{name:'文件修订',exact:true})).toBeVisible();
 const delayedText='# 延迟保存验收\n这一份提交只保存一次。';await page.getByRole('button',{name:'源码',exact:true}).click();await page.getByRole('textbox',{name:'编辑文本'}).fill(delayedText);
 let releaseSave!:()=>void,deliveredSave!:()=>void,receivedSave!:(value:{status:string;fileVersionId:string})=>void;const saveGate=new Promise<void>(resolve=>{releaseSave=resolve;}),saveDelivered=new Promise<void>(resolve=>{deliveredSave=resolve;}),savedResponse=new Promise<{status:string;fileVersionId:string}>(resolve=>{receivedSave=resolve;});
 const delayedSaveRoute='**/api/jadera/assets/*/revisions?*';await page.route(delayedSaveRoute,async route=>{const response=await route.fetch();const value=await response.json();receivedSave(value);await saveGate;try{await route.fulfill({response});}finally{deliveredSave();}});
 let delayedResult:{status:string;fileVersionId:string};try{
  await page.getByRole('button',{name:'保存新修订',exact:true}).click();delayedResult=await savedResponse;assert.equal(delayedResult.status,'succeeded');await expect(page.getByRole('textbox',{name:'编辑文本'})).toHaveAttribute('readonly','');
  page.once('dialog',async dialog=>{assert.equal(dialog.type(),'confirm');await dialog.accept();});await page.getByRole('combobox',{name:'文件修订',exact:true}).selectOption(fileId);await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('中文验收');const leftUrl=page.url();assert(leftUrl.includes(fileId));
  const settled=page.waitForResponse(r=>r.url().includes('/revisions?')&&r.request().method()==='POST');releaseSave();await (await settled).finished();await saveDelivered;await page.waitForLoadState('networkidle');assert.equal(page.url(),leftUrl,'an old save response must not navigate back from the selected file');await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('中文验收');
 }finally{releaseSave();await saveDelivered;await page.unroute(delayedSaveRoute);}
 const retained=await context.request.get(origin+'/api/jadera/files/'+delayedResult.fileVersionId+'/content?projectId='+projectId+'&versionId='+versionId);assert.equal(retained.status(),200);assert.equal((await retained.body()).toString(),delayedText);assert.equal((await json('projects/'+projectId+'/overview')).body.versions[0].configuration.files[1].fileVersionId,fileId);

 await page.goto(origin+'/projects/'+projectId+'/files/'+delayedResult.fileVersionId+'?versionId='+versionId);await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('延迟保存验收');await page.getByRole('button',{name:'源码',exact:true}).click();await page.getByRole('textbox',{name:'编辑文本'}).fill('# 尚未成功的下一份内容');
 let releaseFailure!:()=>void,failureSeen!:()=>void,failureDelivered!:()=>void;const failureGate=new Promise<void>(resolve=>{releaseFailure=resolve;}),failureRequest=new Promise<void>(resolve=>{failureSeen=resolve;}),failureDone=new Promise<void>(resolve=>{failureDelivered=resolve;});
 await page.route(delayedSaveRoute,async route=>{failureSeen();await failureGate;try{await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'延迟的保存连接错误'}})});}finally{failureDelivered();}});
 try{await page.getByRole('button',{name:'保存新修订',exact:true}).click();await failureRequest;await expect(page.getByRole('textbox',{name:'编辑文本'})).toHaveAttribute('readonly','');page.once('dialog',async dialog=>{await dialog.accept();});await page.getByRole('combobox',{name:'文件修订',exact:true}).selectOption(fileId);await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('中文验收');const currentUrl=page.url();const failedResponse=page.waitForResponse(r=>r.url().includes('/revisions?')&&r.status()===503);releaseFailure();await (await failedResponse).finished();await failureDone;await page.waitForLoadState('networkidle');assert.equal(page.url(),currentUrl);await expect(page.getByText('延迟的保存连接错误',{exact:true})).toHaveCount(0);await expect(page.getByRole('article',{name:'阅读内容'})).toContainText('中文验收');}finally{releaseFailure();await failureDone;await page.unroute(delayedSaveRoute);}

 const media=JSON.parse(fs.readFileSync('../../agent-server/test-support/r32-media-fixtures.json','utf8')),mediaValue=await fixture.setup();
 mediaValue.files.push({...await fixture.upload(pdfBytes(),'中文依据.pdf','attachment'),purpose:'attachment'});
 for(const [ext,b64] of Object.entries(media))mediaValue.files.push({...await fixture.upload(Buffer.from(b64 as string,'base64'),'sample.'+ext,'asset'),purpose:'asset'});
 mediaValue.files.push({...await fixture.upload('not pdf','broken.pdf','attachment'),purpose:'attachment'});
 const encrypted=JSON.parse(fs.readFileSync('../../agent-server/test-support/r32-encrypted-pdf.json','utf8'));mediaValue.files.push({...await fixture.upload(Buffer.from(encrypted.encryptedPdf,'base64'),'encrypted.pdf','attachment'),purpose:'attachment'});
 const mediaProject=await fixture.start(mediaValue),mediaBase='/projects/'+mediaProject.projectId+'/files/';
 await page.setViewportSize({width:1655,height:881});
 await page.goto(origin+mediaBase+mediaValue.files[1].fileVersionId+'#page=2');
 await expect(page.getByRole('spinbutton',{name:'PDF页码'})).toHaveValue('2');await expect.poll(()=>page.locator('.document-pdf-viewport canvas').evaluate(e=>(e as HTMLCanvasElement).width)).toBeGreaterThan(500);
 await expect(page.locator('.document-pdf-viewport .textLayer')).toContainText('技术要求');
 await page.getByRole('textbox',{name:'搜索PDF'}).fill('验收说明');await page.getByRole('button',{name:'搜索',exact:true}).click();await expect(page.getByRole('spinbutton',{name:'PDF页码'})).toHaveValue('3');await expect(page.locator('.document-pdf-viewport .textLayer')).toContainText('验收说明');await page.getByRole('button',{name:'适宽',exact:true}).click();await screenshot('pdf-chinese-page3');
 for(const file of mediaValue.files.slice(2,6)){
  await page.goto(origin+mediaBase+file.fileVersionId);await expect.poll(()=>page.locator('.document-image img').evaluate(e=>(e as HTMLImageElement).naturalWidth)).toBe(32);await page.getByRole('button',{name:'放大',exact:true}).click();await page.getByRole('button',{name:'旋转',exact:true}).click();await screenshot('image-'+file.fileVersionId.slice(0,6));
  if(file===mediaValue.files[5]){await page.getByRole('button',{name:'暂停动画'}).click();await expect(page.getByRole('button',{name:'播放动画'})).toBeVisible();await page.getByRole('button',{name:'播放动画'}).click();}
 }
 const unavailablePdf='**/api/jadera/files/'+mediaValue.files[1].fileVersionId+'/content?*';
 await page.route(unavailablePdf,route=>route.fulfill({status:503,json:{error:{code:'OBJECT_FAILED'}}}));
 await page.goto(origin+mediaBase+mediaValue.files[1].fileVersionId);
 await expect(page.getByRole('region',{name:'文件工作台'}).getByRole('alert')).toContainText('暂时无法读取PDF');
 await page.unroute(unavailablePdf);
 await page.goto(origin+mediaBase+mediaValue.files.at(-2)!.fileVersionId);await expect(page.getByRole('region',{name:'文件工作台'}).getByRole('alert')).toContainText('PDF无法读取');
 const rawDownload=await context.request.get(origin+'/api/jadera/files/'+mediaValue.files.at(-2)!.fileVersionId+'?projectId='+mediaProject.projectId);assert.equal(rawDownload.status(),200);assert.equal((await rawDownload.body()).toString(),'not pdf');
 await page.goto(origin+mediaBase+mediaValue.files.at(-1)!.fileVersionId);await expect(page.getByRole('region',{name:'文件工作台'}).getByRole('alert')).toContainText('密码');
 assert.equal(errors.length,0,errors.join('\n'));
 fs.writeFileSync(path.join(evidence,'browser-results.json'),JSON.stringify({status:'passed',cases:['J32-02','J32-04','J32-05','J32-06','J32-07','J32-08','J32-09','J32-10','J32-11','J32-12'],viewports:[614,1046,1655],productionBuild:true,saveLocksText:true,oldSaveDoesNotNavigate:true,oldSaveErrorDoesNotLeak:true,delayedSaveBytesRetained:true,consoleErrors:errors,paidCalls:0},null,2)+'\n');console.log(JSON.stringify({status:'passed',newId,errors}));
}catch(e){await screenshot('failure').catch(()=>{});console.error(JSON.stringify({path:new URL(page.url()).pathname,counts:auth.counts,cookieNames:(await context.cookies()).map(c=>c.name),errors}));throw e;}
finally{await browser.close();if(child.exitCode===null){child.kill();await once(child,'exit').catch(()=>{});}logs.end();await redis.quit();await resp?.close();await auth.close();await env.close();}
