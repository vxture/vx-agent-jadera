import assert from 'node:assert/strict';
import http from 'node:http';
import {writingFixture} from '../../../agent-server/test-support/r34-fixtures.mjs';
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
import {createDeliveryWorkflow} from '../../../agent-server/dist/delivery/workflow.js';
import {conversionFixture} from '../../../agent-server/test-support/r35-fixtures.mjs';
import {cmd} from '../../../agent-server/test-support/r31-fixtures.mjs';
import {createVault} from '../server/vault';

const evidence=path.resolve('../../out/markdown-evidence/browser');fs.mkdirSync(evidence,{recursive:true});
const env=await r31Environment(),fixture=await writingFixture(env,{chapters:1});
await fixture.prepare();await fixture.finish();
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
 JADERA_CLOUD_DELIVERY_WORKER_ENABLED:'true',JADERA_CLOUD_DELIVERY_PROFILE:'markdown-mvp',
 JADERA_CLOUD_ORIGIN:origin,JADERA_CLOUD_ISSUER:auth.origin,JADERA_CLOUD_PLATFORM_ORIGIN:auth.origin,
 JADERA_CLOUD_CLIENT_SECRET:auth.secret,JADERA_CLOUD_PRODUCT_ID:fixture.binding.productId,
 JADERA_CLOUD_REDIS_URL:redisUrl,JADERA_CLOUD_SESSION_KEY:sessionKey.toString('hex'),JADERA_CLOUD_DATABASE_URL:fixture.serviceUrl,
 JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({region:'oss-cn-beijing',bucket:'r13-test-only',prefix:'r13-acceptance/fixture/',fixtureOrigin:fixture.oss.origin,credentials:{accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential'}})}});
child.stdout.pipe(logs);child.stderr.pipe(logs);
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{})});
const context=await browser.newContext({viewport:{width:1655,height:881}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
const vault=createVault(redis,sessionKey,'jadera:cloud:');
const json=async(resource:string,body?:unknown)=>{const response=await context.request.fetch(origin+'/api/jadera/'+resource,{method:body===undefined?'GET':'POST',headers:{origin},...(body===undefined?{}:{data:body})});assert.equal(response.status(),200,await response.text());return response.json();};
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 await page.goto(origin+'/projects');await page.getByRole('link',{name:'登录工作空间',exact:true}).click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();
 const base='projects/'+fixture.projectId+'/versions/'+fixture.versionId+'/delivery',url='/projects/'+fixture.projectId+'/versions/'+fixture.versionId+'/export';
 await page.goto(origin+url);await expect(page.getByRole('combobox',{name:'成果格式',exact:true})).toHaveValue('md');await expect(page.locator('.delivery-content')).toContainText('不依赖 Office');
 assert.equal((await json(base)).markdownOnly,true);
 await expect(page.getByRole('combobox',{name:'成果格式',exact:true}).locator('option')).toHaveCount(1);
 const rejected=await context.request.post(origin+'/api/jadera/'+base+'/start',{headers:{origin},data:{
  schemaVersion:1,requestId:randomUUID(),idempotencyKey:randomUUID(),expectedRevision:'0',
  payload:{fingerprint:'0'.repeat(64),mode:'candidate',formats:['docx','pdf']}}});
 assert.equal((await rejected.json()).error?.code,'DELIVERY_NOT_READY');
 assert.equal((await json(base)).deliveries.length,0);
 cases.push('MD06-production-profile-blocks-new-DOCX-and-PDF');
 await page.getByRole('button',{name:'更新 Markdown 内容稿',exact:true}).click();await expect(page.getByRole('button',{name:'收起小瑜',exact:true})).toBeVisible();
 await expect.poll(async()=>(await json(base)).deliveries[0]?.execution.state,{timeout:30000}).toBe('succeeded');await expect(page.locator('.delivery-output')).toHaveCount(1);await expect(page.locator('.delivery-output').getByText('内容校核稿',{exact:true})).toBeVisible();cases.push('MD01-default-Markdown-real-durable-task-without-Office');
 const d=(await json(base)).deliveries[0],entry=d.entries[0];assert.equal(entry.format,'md');assert.equal(d.execution.calls.length,0);
 const event=page.waitForEvent('download');await page.getByRole('link',{name:'下载MD',exact:true}).click();const download=await event;const file=path.join(evidence,'browser-download.md');await download.saveAs(file);const bytes=fs.readFileSync(file);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);assert(bytes.toString('utf8').includes('实施单元'));assert(download.suggestedFilename().endsWith('.md'));cases.push('MD02-browser-download-byte-hash');
 const endpoint=origin+'/api/jadera/'+base+'/'+d.id+'/downloads/md';assert.equal((await context.request.head(endpoint)).status(),200);const range=await context.request.get(endpoint,{headers:{range:'bytes=0-19'}});assert.equal(range.status(),206);assert.equal((await range.body()).length,20);assert.equal((await context.request.get(endpoint.replace(fixture.projectId,randomUUID()))).status(),404);cases.push('MD03-HEAD-range-and-project-authorization');
 await page.reload();await expect(page.locator('.delivery-output')).toHaveCount(1);await page.getByRole('link',{name:'浏览MD',exact:true}).click();await expect(page.locator('.document-workspace')).toBeVisible();await expect(page.locator('.document-workspace')).toContainText('实施单元');cases.push('MD04-reload-and-existing-Markdown-reader');
 for(const width of [614,1655])for(const theme of ['light','dark']){await page.setViewportSize({width,height:881});await page.goto(origin+url);await expect(page.locator('.delivery-output')).toHaveCount(1);await page.evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',t==='dark');},theme);if(width<=860&&await page.getByRole('button',{name:'收起小瑜'}).isVisible())await page.getByRole('button',{name:'收起小瑜'}).click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(evidence,'markdown-'+width+'-'+theme+'.png')});}cases.push('MD05-responsive-light-dark');
 assert.equal(errors.length,0,errors.join('\n'));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({status:'passed',cases,paidCalls:0,normalOidc:true,actualNext:true,postgres:true,officeCalls:0,errors},null,2)+'\n');console.log(JSON.stringify({status:'passed',cases:cases.length}));
}catch(e){fs.writeFileSync(path.join(evidence,'failure-errors.json'),JSON.stringify({errors,message:e instanceof Error?e.message:'Browser acceptance failed'},null,2));await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw e;}finally{await browser.close();child.kill();await once(child,'exit').catch(()=>{});await new Promise<void>(r=>logs.end(()=>r()));await auth.close();await env.close();await redis.quit();await resp?.close();}
