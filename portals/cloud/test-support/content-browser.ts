import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import Redis from 'ioredis';
import {localResp} from './resp';
import {oidcFixture} from './oidc.mjs';
import {r31Environment} from '../../../agent-server/test-support/r31-fixtures.mjs';
import {syntheticServices} from '../../../agent-server/test-support/r33-fixtures.mjs';
import {writingServices} from '../../../agent-server/test-support/r34-fixtures.mjs';

const evidence=path.resolve('../../out/content-evidence/browser');fs.mkdirSync(evidence,{recursive:true});
const env=await r31Environment(),fixture=await env.fixture(),setup=await fixture.setup();setup.version.requirements.targetPages=4;setup.files=[{...await fixture.upload('必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。','Content-browser.md'),purpose:'main'}];const project=await fixture.start(setup);
const auth=await oidcFixture(fixture.binding),resp=process.env.R31_REDIS_URL?null:await localResp(),redisUrl=process.env.R31_REDIS_URL??resp!.url,redis=new Redis(redisUrl);
const port=await new Promise<number>(r=>{const server=net.createServer();server.listen(0,'127.0.0.1',()=>{const port=(server.address() as net.AddressInfo).port;server.close(()=>r(port));});}),origin='http://127.0.0.1:'+port;
const tender=syntheticServices(),writing=writingServices({evidence:true}),requests=new Set<string>();let release!:()=>void,held=false;const gate=new Promise<void>(r=>{release=r;});
const capabilities=http.createServer(async(req,res)=>{try{let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);assert.equal(req.url,'/v1/chat');assert.equal(body.tenantId,fixture.binding.tenantId);assert(!requests.has(body.requestId),'No duplicate model transport');requests.add(body.requestId);
 const input=JSON.parse(body.messages[1].content),service=input.content||Array.isArray(input.evidence)?writing:tender;
 res.writeHead(200,{'content-type':'text/event-stream'});const event=(v:unknown)=>res.write('data: '+JSON.stringify(v)+'\n\n');
 const answer=await service.atlas(body,async()=>{event({type:'reasoning',delta:'仅用于计数的合成验证输出'});},new AbortController().signal);
 if(!held){held=true;await gate;}event({type:'text',delta:answer.message.content});event({type:'done',modelCode:'fixture',finishReason:'stop',usage:answer.usage});res.end('data: [DONE]\n\n');
 }catch{if(!res.headersSent)res.writeHead(500);res.end();}});
await new Promise<void>(r=>capabilities.listen(0,'127.0.0.1',r));const capabilityOrigin='http://127.0.0.1:'+(capabilities.address() as net.AddressInfo).port;
const standalone=path.resolve('.next/standalone/portals/cloud/server.js');if(process.platform!=='win32'){fs.cpSync('.next/static',path.join(path.dirname(standalone),'.next/static'),{recursive:true});fs.cpSync('public',path.join(path.dirname(standalone),'public'),{recursive:true});}
const logs=fs.createWriteStream(path.join(evidence,'web-server.log'));
const child=spawn(process.execPath,process.platform==='win32'?['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)]:[standalone],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',JADERA_CLOUD_TENDER_WORKER_ENABLED:'true',JADERA_CLOUD_ATLAS_ORIGIN:capabilityOrigin,JADERA_CLOUD_RUNOS_ORIGIN:capabilityOrigin,JADERA_CLOUD_AI_ENDPOINT:'fixture',JADERA_CLOUD_AI_POLICY_REVISION:'fixture-1',JADERA_CLOUD_AI_COST_POLICY:JSON.stringify({revision:'fixture-1',validUntil:new Date(Date.now()+3600000).toISOString(),inputPerMillion:0,outputPerMillion:0,maxTotalCny:0,runosMaxUnitCny:0,contentBudget:{calls:40,input:1000000,output:100000,providers:{atlas:39,runos:1}},writingBudget:{calls:20,input:1000000,output:32000,providers:{atlas:20,runos:0}}}),JADERA_CLOUD_ORIGIN:origin,JADERA_CLOUD_ISSUER:auth.origin,JADERA_CLOUD_PLATFORM_ORIGIN:auth.origin,JADERA_CLOUD_CLIENT_SECRET:auth.secret,JADERA_CLOUD_PRODUCT_ID:fixture.binding.productId,JADERA_CLOUD_REDIS_URL:redisUrl,JADERA_CLOUD_SESSION_KEY:randomBytes(32).toString('hex'),JADERA_CLOUD_DATABASE_URL:fixture.serviceUrl,JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({region:'oss-cn-beijing',bucket:'r13-test-only',prefix:'r13-acceptance/fixture/',fixtureOrigin:fixture.oss.origin,credentials:{accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential'}})}});
child.stdout.pipe(logs);child.stderr.pipe(logs);
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{})}),context=await browser.newContext({viewport:{width:1655,height:881}}),errors:string[]=[],cases:string[]=[];let page=await context.newPage();context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));page.on('pageerror',e=>errors.push(e.message));
const base='projects/'+project.projectId+'/versions/'+project.versionId,analysis='/'+base+'/analysis';
const read=async()=>{const response=await context.request.get(origin+'/api/jadera/'+base+'/content');assert.equal(response.status(),200,await response.text());return response.json();};
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 await page.goto(origin+'/projects');await page.getByRole('link',{name:'登录工作空间',exact:true}).click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();
 await page.goto(origin+analysis);await expect(page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true})).toBeEnabled();await page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true}).click();
 await expect(page.locator('.cloud-assistant .content-progress')).toBeVisible();await expect.poll(()=>requests.size,{timeout:30000}).toBe(1);await expect(page.locator('.content-controller .content-live-counts')).toBeVisible({timeout:20000});
 await expect.poll(async()=>Number((await page.locator('.content-controller .content-live-counts b').nth(1).innerText()).replaceAll(',','')),{timeout:20000}).toBeGreaterThan(0);
 await expect(page.getByRole('button',{name:'取消整版任务',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'交给小瑜',exact:true})).toHaveCount(0);
 for(const width of [1366,1046]){
  await page.setViewportSize({width,height:881});
  await expect.poll(async()=> (await page.locator('.content-controller .content-progress-title strong').boundingBox())?.height??Infinity).toBeLessThan(40);
  await expect.poll(async()=> (await page.locator('.content-controller .content-progress').boundingBox())?.width??0).toBeGreaterThan(300);
  await expect.poll(async()=> (await page.locator('.tender-scroll').boundingBox())?.height??0).toBeGreaterThan(400);
 }
 await page.setViewportSize({width:1655,height:881});
 await page.screenshot({path:path.join(evidence,'content-running-wide.png'),fullPage:true});cases.push('One action starts the durable goal and opens Xiaoyu with real stream counters');
 await page.locator('.cloud-brand').click();await expect(page.locator('.cloud-assistant .content-progress')).toBeVisible();await page.close();release();
 await expect.poll(async()=> (await read()).execution?.state,{timeout:120000,intervals:[1000]}).toBe('succeeded');assert.equal(requests.size,5);cases.push('Leaving and closing the execution page does not stop the server workflow or duplicate calls');
 page=await context.newPage();await page.goto(origin+'/'+base+'/export');await expect(page.locator('.content-controller')).toContainText('3 / 3');await expect(page.getByRole('link',{name:'下载MD',exact:true})).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'下载MD',exact:true}).click()]);const saved=path.join(evidence,'browser-output.md');await download.saveAs(saved);const bytes=fs.readFileSync(saved),view=await read();assert.equal(createHash('sha256').update(bytes).digest('hex'),view.deliveries[0].entries[0].hash);assert(bytes.toString('utf8').includes('引用依据'));cases.push('Reload displays the same goal and the downloaded MD hash matches its immutable manifest');
 await page.route('**/api/jadera/**/content',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'连接测试中断'}})}));await expect(page.locator('.content-controller')).toContainText('保留上次进展',{timeout:10000});await expect(page.locator('.content-controller')).toContainText('3 / 3');cases.push('A failed poll retains the previous nonzero snapshot and clearly marks it stale');await page.unroute('**/api/jadera/**/content');
 for(const width of [1655,1046]){await page.setViewportSize({width,height:881});await expect.poll(()=>page.evaluate(()=>{const nav=document.querySelector('.cloud-nav')!.getBoundingClientRect(),main=document.querySelector('.cloud-main')!.getBoundingClientRect();return Math.abs(nav.right-main.left)<1;})).toBe(true);await page.screenshot({path:path.join(evidence,'content-complete-'+width+'.png'),fullPage:true});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);}cases.push('Wide and narrow layout preserve the shared header and show both panels without horizontal overflow');
 assert.equal((await fixture.files.read(fixture.scope,setup.files[0]!.fileVersionId)).sha256,createHash('sha256').update('必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。').digest('hex'));assert.equal(errors.length,0,errors.join('\n'));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({schema:'jadera-content-browser/1',cases,fixtureModelRequests:requests.size,realModelRequests:0,sourceUnchanged:true,errors},null,2)+'\n');console.log(JSON.stringify({passed:cases.length,fixtureModelRequests:requests.size,realModelRequests:0}));
}finally{release();await context.close();await browser.close();if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}logs.end();await new Promise<void>(r=>capabilities.close(()=>r()));await redis.quit();await resp?.close();await auth.close();await env.close();}
