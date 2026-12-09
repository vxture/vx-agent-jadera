import assert from 'node:assert/strict';
import http from 'node:http';
import {syntheticServices} from '../../../agent-server/test-support/r33-fixtures.mjs';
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

const evidence=path.resolve('../../out/r33-evidence/browser');fs.mkdirSync(evidence,{recursive:true});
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
let releaseModel!:()=>void;const held=new Promise<void>(r=>{releaseModel=r;});let hold=true;
const services=syntheticServices(),capabilities=http.createServer(async(req,res)=>{try{let raw='';for await(const c of req)raw+=c;const body=JSON.parse(raw);assert.equal(req.url,'/v1/chat');assert.equal(body.tenantId,fixture.binding.tenantId);assert.equal(body.maxTokens,2048);assert.equal(body.thinking,'off');assert.equal(body.usageType,'normal');assert(req.headers.authorization?.startsWith('Bearer '));
res.writeHead(200,{'content-type':'text/event-stream'});const event=(v:unknown)=>res.write('data: '+JSON.stringify(v)+'\n\n');
const answer=await services.atlas(body,async()=>{event({type:'reasoning',delta:'仅计数的测试输出'});},new AbortController().signal);
event({type:'text',delta:answer.message.content});if(hold){hold=false;await held;}
event({type:'done',modelCode:'fixture',finishReason:'stop',usage:answer.usage});res.end('data: [DONE]\n\n');
}catch{res.writeHead(500);res.end();}});await new Promise<void>(r=>capabilities.listen(0,'127.0.0.1',r));const capabilityOrigin='http://127.0.0.1:'+(capabilities.address() as net.AddressInfo).port;
const child=spawn(process.execPath,process.platform==='win32'?['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)]:[standalone],{
 cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',
 JADERA_CLOUD_TENDER_WORKER_ENABLED:'true',JADERA_CLOUD_ATLAS_ORIGIN:capabilityOrigin,JADERA_CLOUD_RUNOS_ORIGIN:capabilityOrigin,JADERA_CLOUD_AI_ENDPOINT:'fixture',JADERA_CLOUD_AI_POLICY_REVISION:'fixture-1',JADERA_CLOUD_AI_COST_POLICY:JSON.stringify({revision:'fixture-1',validUntil:new Date(Date.now()+3600000).toISOString(),inputPerMillion:0,outputPerMillion:0,maxTotalCny:0}),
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
 const project=await fixture.start(),root='projects/'+project.projectId+'/versions/'+project.versionId+'/workflow',url='/projects/'+project.projectId+'/versions/'+project.versionId;
 await page.goto(origin+url+'/analysis');await page.getByRole('button',{name:'交给小瑜',exact:true}).click();await expect(page.getByRole('button',{name:'收起小瑜'})).toBeVisible();await expect(page.locator('.tender-live').first()).toContainText('已收到正文');
 const calls=services.calls.model;assert.equal(calls,1);await page.locator('.cloud-brand').click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();await expect(page.locator('.cloud-project-card')).toContainText('正在处理');await expect(page.locator('.tender-assistant')).toContainText('提取与核验要求');
 releaseModel();await expect.poll(async()=> (await json(root)).execution?.state,{timeout:30000}).toBe('succeeded');assert.equal(services.calls.model,2);cases.push('J33-background-after-navigation');
 await page.goto(origin+url+'/requirements');await expect(page.locator('.tender-requirements')).toContainText('必须提交实施方案');await page.getByRole('button',{name:'查看原文引用'}).click();await expect(page.getByRole('dialog',{name:'原文引用'})).toContainText('synthetic tender');await page.getByRole('button',{name:'关闭原文引用'}).click();
 await page.getByRole('button',{name:'调整要求',exact:true}).click();await page.getByRole('textbox',{name:'调整需求内容'}).fill('提交详细实施方案');page.once('dialog',d=>void d.dismiss());await page.getByRole('link',{name:'03 编制规划'}).click();await expect(page.getByRole('textbox',{name:'调整需求内容'})).toHaveValue('提交详细实施方案');
 await page.getByRole('button',{name:'保存需求修订'}).click();await expect(page.getByRole('button',{name:'按当前输入继续'})).toBeVisible();await page.getByRole('button',{name:'按当前输入继续'}).click();await expect.poll(async()=> (await json(root)).execution?.state,{timeout:30000}).toBe('succeeded');assert.equal(services.calls.model,3);await expect(page.locator('.tender-progress').first()).toContainText('已完成');cases.push('J33-edit-invalidation-local-reuse');
 await page.getByRole('link',{name:'03 编制规划'}).click();await expect(page.locator('.tender-outline')).toContainText('实施方案');await page.getByRole('button',{name:'调整编制规划'}).click();await page.getByRole('textbox',{name:'目录标题1'}).fill('交付实施方案');
 let releaseSnapshot!:()=>void;const snapshotHeld=new Promise<void>(r=>{releaseSnapshot=r;});let savedLostReply!:()=>void;const lostReplySaved=new Promise<void>(r=>{savedLostReply=r;});await page.route('**/workflow/planning',async route=>{const response=await route.fetch();assert.equal(response.status(),200,await response.text());await page.route('**/workflow',async pending=>{await snapshotHeld;await pending.continue();},{times:1});await route.abort('failed');savedLostReply();},{times:1});await page.getByRole('button',{name:'保存规划修订'}).click();await lostReplySaved;await expect(page.locator('.cloud-message.error')).toBeVisible();await expect(page.getByRole('button',{name:'保存规划修订'})).toBeEnabled();releaseSnapshot();const saved=await json(root),count=saved.history.outlines.length;
 await page.getByRole('button',{name:'保存规划修订'}).click();await expect(page.locator('.tender-outline')).toContainText('交付实施方案');await expect(page.getByRole('button',{name:'调整编制规划'})).toBeVisible();assert.equal((await json(root)).history.outlines.length,count);assert.equal(services.calls.model,3);cases.push('J33-stable-outline-edits-and-lost-response-replay');
 await page.getByRole('button',{name:'调整编制规划'}).click();await page.getByRole('textbox',{name:'目录标题1'}).fill('仍在编辑的本地标题');const current=await json(root),node=current.nodes[0];await json(root+'/planning',{schemaVersion:1,requestId:randomUUID(),idempotencyKey:randomUUID(),expectedRevision:current.workflow.rev,payload:{plan:{nodes:[{key:node.section_spec.logicalKey,parent:null,title:'另一次会话已保存的标题',pages:node.section_spec.pages,purpose:node.section_spec.purpose,requirements:current.links.map((l:{requirement_revision_id:string})=>l.requirement_revision_id)}]}}});
 await page.getByRole('button',{name:'刷新',exact:true}).click();await expect(page.locator('.tender-outline')).toContainText('另一次会话已保存的标题');await page.getByRole('button',{name:'保存规划修订'}).click();await expect(page.locator('.cloud-message.error')).toBeVisible();await expect(page.getByRole('textbox',{name:'目录标题1'})).toHaveValue('仍在编辑的本地标题');assert.equal((await json(root)).nodes[0].title,'另一次会话已保存的标题');page.once('dialog',d=>void d.accept());await page.getByRole('button',{name:'取消调整'}).click();cases.push('J33-stale-editor-preserves-input-without-overwrite');
 await page.route('**/workflow',async route=>{const response=await route.fetch(),v=await response.json(),original=v.nodes[0];if(original){const child={...original,id:original.id+'-child',parent_node_id:original.id,rank:1,title:'技术实施小节'};v.nodes=[{...original,title:'技术方案',section_spec:{...original.section_spec,pages:0}},child];}await route.fulfill({response,json:v});});
 await page.goto(origin+url+'/planning');await expect(page.locator('.tender-outline')).toContainText('汇总 80 页');await expect(page.locator('.tender-outline article').nth(1)).toHaveCSS('margin-inline-start','12px');cases.push('J33-outline-parent-rollup-and-hierarchy');
 for(const width of [1655,1046,614])for(const stage of ['analysis','requirements','planning'])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:881});await page.goto(origin+url+'/'+stage);await expect(page.locator('.tender-workspace')).toBeVisible();await expect(page.locator('.tender-progress').first()).toContainText('已完成');await page.evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',t==='dark');},theme);
  const layout=await page.evaluate(()=>({width:innerWidth,body:document.documentElement.scrollWidth,headers:[...document.querySelectorAll('.cloud-header,.cloud-assistant>header,.tender-context')].map(e=>e.getBoundingClientRect().height),underlines:[...document.querySelectorAll('a')].filter(e=>getComputedStyle(e).textDecorationLine.includes('underline')).length}));assert(layout.body<=layout.width,JSON.stringify(layout));assert(layout.headers.every(h=>h===48));assert.equal(layout.underlines,0);
  if(stage==='planning'&&theme==='dark')await page.screenshot({path:path.join(evidence,stage+'-'+width+'.png'),fullPage:false});cases.push('J33-layout-'+width+'-'+stage+'-'+theme);
 }
 assert.equal(errors.length,0,errors.join('\n'));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({status:'passed',cases,modelCalls:services.calls.model,paidCalls:0,normalOidc:true,actualNext:true,postgres:true,errors},null,2)+'\n');console.log(JSON.stringify({status:'passed',cases:cases.length,modelCalls:services.calls.model}));
}catch(e){await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw e;}
finally{releaseModel();await browser.close();if(child.exitCode===null){child.kill();await once(child,'exit').catch(()=>{});}logs.end();capabilities.closeAllConnections();await new Promise<void>(r=>capabilities.close(()=>r()));await redis.quit();await resp?.close();await auth.close();await env.close();}
