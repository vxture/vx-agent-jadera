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

const evidence=path.resolve('../../out/r35-evidence/browser');fs.mkdirSync(evidence,{recursive:true});
const env=await r31Environment(),fixture=await writingFixture(env);
await fixture.prepare();await fixture.finish();
const delivery=createDeliveryWorkflow({persistence:fixture.persistence,files:fixture.files,getScope:fixture.getScope,converter:conversionFixture()});const seed=await delivery.service.preview(fixture.scope,fixture.projectId,fixture.versionId);await delivery.start(fixture.projectId,fixture.versionId,cmd({fingerprint:seed.fingerprint,formats:['docx','pdf'],mode:'draft'}));for(let i=0;i<6;i++)await delivery.tick('browser-seed');
const seeded=(await delivery.read(fixture.projectId,fixture.versionId)).deliveries[0];assert.equal(seeded.entries.length,3);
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
 JADERA_CLOUD_DELIVERY_WORKER_ENABLED:'true',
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
 const base='projects/'+fixture.projectId+'/versions/'+fixture.versionId+'/delivery',url='/projects/'+fixture.projectId+'/versions/'+fixture.versionId;
 assert.equal((await json('bootstrap')).canApprove,true);
 await page.goto(origin+url+'/layout');await expect(page.locator('.delivery-output')).toHaveCount(1);await json(base+'/preview');assert.equal((await json(base)).deliveries.length,1);cases.push('D35-02-read-preview-no-side-effect');
 await page.getByRole('combobox',{name:'成果格式',exact:true}).selectOption('pdf');
 await page.getByRole('button',{name:'交给小瑜生成成果',exact:true}).click();await expect(page.getByRole('button',{name:'收起小瑜',exact:true})).toBeVisible();await expect.poll(async()=>(await json(base)).deliveries[0].execution.state,{timeout:30000}).toBe('waiting_capability');await expect(page.locator('.delivery-output')).toHaveCount(2);const waiting=(await json(base)).deliveries[0];await page.getByRole('button',{name:'重新检查转换能力',exact:true}).click();await expect.poll(async()=>{const d=(await json(base)).deliveries[0];return d.id===waiting.id&&BigInt(d.execution.sourceSequence)>BigInt(waiting.execution.sourceSequence)&&d.execution.state==='waiting_capability';},{timeout:30000}).toBe(true);assert.equal((await json(base)).deliveries.length,2);cases.push('D35-29-real-durable-progress-opens-global-assistant');
 await page.locator('.cloud-header').getByRole('link',{name:'标书项目',exact:true}).click();await expect(page.locator('.tender-assistant')).toContainText('DOCX已保留');await page.reload();await expect(page.locator('.tender-assistant')).toContainText('PDF等待');await page.goto(origin+url+'/export');await expect(page.locator('.delivery-output')).toHaveCount(2);cases.push('D35-30-home-reload-retains-run-and-assistant');
 const current=(await json(base)).deliveries[0],link=page.locator('.delivery-output').first().getByRole('link',{name:'下载DOCX',exact:true});const downloadEvent=page.waitForEvent('download');await link.click();const download=await downloadEvent;const filePath=path.join(evidence,'browser-download.docx');await download.saveAs(filePath);assert.equal(createHash('sha256').update(fs.readFileSync(filePath)).digest('hex'),current.entries[0].sha256);cases.push('D35-18-actual-browser-download-sha256');
 const dl=origin+'/api/jadera/'+base+'/'+current.id+'/downloads/docx',head=await context.request.head(dl);assert.equal(head.status(),200);assert.equal((await head.body()).length,0);const range=await context.request.get(dl,{headers:{range:'bytes=0-19'}});assert.equal(range.status(),206);assert.equal((await range.body()).length,20);assert.equal((await context.request.get(dl.replace(fixture.projectId,randomUUID()))).status(),404);cases.push('D35-23-HEAD-Range-project-authorization');
 await page.locator('.delivery-output').first().getByRole('link',{name:'浏览DOCX',exact:true}).click();await expect(page.locator('.document-workspace')).toBeVisible();await expect(page.locator('.document-workspace')).toContainText('投标文件');await expect(page.locator('.document-workspace')).toContainText('原格式');cases.push('D35-32-shared-Office-original-reader-capability-feedback');
 const pdf=seeded.entries.find(e=>e.format==='pdf')!;await page.goto(origin+'/projects/'+fixture.projectId+'/files/'+pdf.file_version_id+'?versionId='+fixture.versionId);await expect(page.getByRole('textbox',{name:'搜索PDF',exact:true})).toBeVisible();await expect(page.getByRole('spinbutton',{name:'PDF页码'})).toHaveValue('1');cases.push('D35-32-shared-PDF-reader-history-protocol-fixture');
 await page.goto(origin+url+'/export');await page.locator('.delivery-output').first().getByRole('button',{name:'创建编辑副本'}).click();await expect(page.locator('.document-workspace')).toContainText('编辑副本');await expect(page.locator('.document-workspace')).toContainText('内部材料');cases.push('D35-22-copy-keeps-original-manifest');
 for(const width of [614,1046,1655])for(const stage of ['layout','export'])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:881});await page.goto(origin+url+'/'+stage);await expect(page.locator('.delivery-output')).toHaveCount(2);await page.evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',t==='dark');},theme);
  if(width<=860&&await page.getByRole('button',{name:'收起小瑜'}).isVisible())await page.getByRole('button',{name:'收起小瑜'}).click();
  const layout=await page.evaluate(()=>({width:innerWidth,body:document.documentElement.scrollWidth,headers:[...document.querySelectorAll('.cloud-header,.cloud-assistant>header,.tender-context')].map(e=>e.getBoundingClientRect().height),underlines:[...document.querySelectorAll('a')].filter(e=>getComputedStyle(e).textDecorationLine.includes('underline')).length,scroll:[...document.querySelectorAll('.tender-scroll')].map(e=>({height:e.clientHeight,scroll:e.scrollHeight}))}));assert(layout.body<=layout.width,JSON.stringify(layout));assert(layout.headers.every(h=>h===48),JSON.stringify(layout));assert.equal(layout.underlines,0);assert(layout.scroll.every(s=>s.height>300&&s.scroll>s.height));await page.keyboard.press('Tab');if(theme==='dark')await page.screenshot({path:path.join(evidence,stage+'-'+width+'.png')});cases.push('D35-31-'+width+'-'+stage+'-'+theme);
 }
 assert.equal(errors.length,0,errors.join('\n'));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({status:'passed',cases,paidCalls:0,normalOidc:true,actualNext:true,postgres:true,pdfSource:'protocol fixture not engine fidelity',errors},null,2)+'\n');console.log(JSON.stringify({status:'passed',cases:cases.length}));
}catch(e){await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw e;}finally{await browser.close();child.kill();await once(child,'exit').catch(()=>{});await new Promise<void>(r=>logs.end(()=>r()));await auth.close();await env.close();await redis.quit();await resp?.close();}
