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
import {collaborationSources,collaborationResponse} from '../../../agent-server/test-support/collaboration-fixtures.mjs';
import {writingServices} from '../../../agent-server/test-support/r34-fixtures.mjs';

const protocolClient=process.env.JADERA_TEST_PROTOCOL_CLIENT??'jadera';
const evidence=path.resolve(process.env.JADERA_TEST_BUSINESS_EVIDENCE??'../../out/business-ux-660/browser');fs.mkdirSync(evidence,{recursive:true});
const env=await r31Environment(),fixture=await env.fixture(),setup=await fixture.setup();setup.version.requirements.targetPages=4;setup.files=[{...await fixture.upload('必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。','Content-browser.md'),purpose:'main'}];const project=await fixture.start(setup);
if(env.cluster.ownedCluster){await env.admin.query("ALTER SYSTEM SET log_error_verbosity='verbose'");await env.admin.query('SELECT pg_reload_conf()');}
const postgresFailureCodes=async()=>{if(!env.cluster.ownedCluster)return [];const data=(await env.admin.query('SHOW data_directory')).rows[0].data_directory,log=fs.readFileSync(path.join(data,'../postgres.log'),'utf8');return log.split('\n').filter(line=>/(?:ERROR|FATAL):/.test(line)).map(line=>line.match(/(?:ERROR|FATAL):\s+([A-Z0-9]{5}):/)?.[1]??'unclassified');};
const auth=await oidcFixture(fixture.binding,{clientId:protocolClient}),resp=process.env.R31_REDIS_URL?null:await localResp(),redisUrl=process.env.R31_REDIS_URL??resp!.url,redis=new Redis(redisUrl);
const port=await new Promise<number>(r=>{const server=net.createServer();server.listen(0,'127.0.0.1',()=>{const port=(server.address() as net.AddressInfo).port;server.close(()=>r(port));});}),origin='http://127.0.0.1:'+port;
const tender=syntheticServices(),writing=writingServices({evidence:true}),requests=new Set<string>();let release!:()=>void,held=false;const gate=new Promise<void>(r=>{release=r;});
const capabilities=http.createServer(async(req,res)=>{try{let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);assert.equal(req.url,'/v1/chat');assert.equal(body.tenantId,fixture.binding.tenantId);assert(!requests.has(body.requestId),'No duplicate model transport');requests.add(body.requestId);
 const input=JSON.parse(body.messages[1].content),service=input.content||Array.isArray(input.evidence)?writing:tender;
 res.writeHead(200,{'content-type':'text/event-stream'});const event=(v:unknown)=>res.write('data: '+JSON.stringify(v)+'\n\n');
 let answer=await service.atlas(body,async()=>{event({type:'reasoning',delta:'仅用于计数的合成验证输出'});},new AbortController().signal);
 const collaborationMode=input.units?.some((u:{text:string})=>u.text.includes('须提交投标报价表'))||input.requirements?.some((r:{text:string})=>r.text.includes('须提交投标报价表'))?'materials':input.units?.some((u:{text:string})=>u.text.includes('验收方式存在互斥选择'))||input.requirements?.some((r:{text:string})=>r.text.includes('上线验收记录'))?'choices':null;
 if(collaborationMode&&service===tender&&!input.sourceEvidence)answer=collaborationResponse(input,answer,collaborationMode);
 else if(input.units?.some((u:{text:string})=>u.text.includes('营业执照'))){const value=JSON.parse(answer.message.content),source=input.units.find((u:{text:string})=>u.text.includes('营业执照'));value.requirements.push({key:'qualification',text:'须提供营业执照复印件',category:'qualification',scope:'included',citations:[{unitId:source.id,quote:'须提供营业执照复印件'}]});answer={...answer,message:{...answer.message,content:JSON.stringify(value)}};}
 else if(input.requirements?.some((r:{category:string})=>r.category==='qualification')){const value=JSON.parse(answer.message.content);if(value.nodes){const node=value.nodes[0],proof=input.requirements.filter((r:{category:string})=>r.category==='qualification').map((r:{id:string})=>r.id),technical=input.requirements.filter((r:{category:string})=>r.category!=='qualification').map((r:{id:string})=>r.id);value.nodes=[{...node,requirements:technical,pages:input.targetPages-1,responses:node.responses.filter((r:{requirementId:string})=>technical.includes(r.requirementId))},{...node,key:'qualification',title:'资格证明',requirements:proof,pages:1,responses:proof.map((requirementId:string)=>({requirementId,kind:'proof',detail:'提交真实营业执照复印件并核对主体有效性'}))}];answer={...answer,message:{...answer.message,content:JSON.stringify(value)}};}}
 if(!held){held=true;await gate;}event({type:'text',delta:answer.message.content});event({type:'done',modelCode:'fixture',finishReason:'stop',usage:answer.usage});res.end('data: [DONE]\n\n');
 }catch{if(!res.headersSent)res.writeHead(500);res.end();}});
await new Promise<void>(r=>capabilities.listen(0,'127.0.0.1',r));const capabilityOrigin='http://127.0.0.1:'+(capabilities.address() as net.AddressInfo).port;
const standalone=path.resolve('.next/standalone/portals/cloud/server.js');if(process.platform!=='win32'){fs.cpSync('.next/static',path.join(path.dirname(standalone),'.next/static'),{recursive:true});fs.cpSync('public',path.join(path.dirname(standalone),'public'),{recursive:true});}
const logs=fs.createWriteStream(path.join(evidence,'web-server.log'));
const child=spawn(process.execPath,process.platform==='win32'?['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)]:[standalone],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',JADERA_CLOUD_TENDER_WORKER_ENABLED:'true',JADERA_CLOUD_ATLAS_ORIGIN:capabilityOrigin,JADERA_CLOUD_RUNOS_ORIGIN:capabilityOrigin,JADERA_CLOUD_AI_ENDPOINT:'fixture',JADERA_CLOUD_AI_POLICY_REVISION:'fixture-1',JADERA_CLOUD_AI_COST_POLICY:JSON.stringify({revision:'fixture-1',validUntil:new Date(Date.now()+3600000).toISOString(),inputPerMillion:0,outputPerMillion:0,maxTotalCny:0,contentBudget:{calls:40,input:1000000,output:100000,providers:{atlas:39,runos:1}},writingBudget:{calls:20,input:1000000,output:32000,providers:{atlas:20,runos:0}}}),JADERA_CLOUD_ORIGIN:origin,JADERA_CLOUD_ISSUER:auth.origin,JADERA_CLOUD_PLATFORM_ORIGIN:auth.origin,JADERA_CLOUD_CLIENT_SECRET:auth.secret,JADERA_CLOUD_CLIENT_ID:protocolClient,JADERA_CLOUD_PRODUCT_ID:fixture.binding.productId,JADERA_CLOUD_REDIS_URL:redisUrl,JADERA_CLOUD_SESSION_KEY:randomBytes(32).toString('hex'),JADERA_CLOUD_DATABASE_URL:fixture.serviceUrl,JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({region:'oss-cn-beijing',bucket:'r13-test-only',prefix:'r13-acceptance/fixture/',fixtureOrigin:fixture.oss.origin,credentials:{accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential'}})}});
child.stdout.pipe(logs);child.stderr.pipe(logs);
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{})}),context=await browser.newContext({viewport:{width:1655,height:881}}),errors:string[]=[],cases:string[]=[];let page=await context.newPage();context.setDefaultTimeout(20000);context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));page.on('pageerror',e=>errors.push(e.message));
const base='projects/'+project.projectId+'/versions/'+project.versionId,analysis='/'+base+'/analysis';
const read=async()=>{const response=await context.request.get(origin+'/api/jadera/'+base+'/content');assert.equal(response.status(),200,await response.text());return response.json();};
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 await page.goto(origin+'/projects');await page.getByRole('link',{name:'登录工作空间',exact:true}).click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();
 release();await page.goto(origin+analysis);await page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true}).click();await expect.poll(async()=>(await read()).execution?.state,{timeout:120000,intervals:[1000]}).toBe('succeeded');

 let releaseRead!:()=>void,seenRead!:()=>void;const readGate=new Promise<void>(r=>{releaseRead=r;}),readStarted=new Promise<void>(r=>{seenRead=r;});let holdRead=true;
 await page.route('**/api/jadera/'+base+'/writing',async route=>{if(holdRead&&route.request().method()==='GET'){holdRead=false;seenRead();await readGate;}await route.continue();});
 await page.goto(origin+'/'+base+'/writing');await readStarted;await expect(page.locator('.tender-workspace[aria-busy="true"]')).toContainText('正在读取');await expect(page.locator('.tender-workspace[aria-busy="true"]')).not.toContainText('0 / 0');
 releaseRead();await expect(page.locator('.tender-workspace[aria-busy="false"]')).toBeVisible();await page.unroute('**/api/jadera/'+base+'/writing');cases.push('B66-loading-distinguishes-unread-data-from-empty-or-unstarted-business');
 // B66: inspect the same completed business across all stages and panel widths.
 const stageAudit:unknown[]=[];
 for(const width of [363,760,1046,1366,1655]){
  await page.setViewportSize({width,height:881});
  for(const stage of ['analysis','requirements','planning','writing','layout','export']){
   await page.goto(origin+'/'+base+'/'+stage);await expect(page.locator('.tender-workspace[aria-busy="false"]')).toBeVisible();if(width<=860){if(await page.getByRole('button',{name:'收起小瑜',exact:true}).isVisible())await page.getByRole('button',{name:'收起小瑜',exact:true}).click();await expect(page.getByRole('dialog',{name:'小瑜智能协作'})).toHaveCount(0);await page.getByRole('button',{name:'展开导航',exact:true}).click();}await expect(page.locator('.workflow-nav')).toHaveCount(1);await expect(page.locator('.content-controller')).toContainText('内容稿已完成',{timeout:20000});await expect(page.locator('.tender-workspace[aria-busy="false"]')).toBeVisible({timeout:20000});const nav=page.getByRole('navigation',{name:'编制流程'});await expect(nav.locator('[data-workflow-stage] a')).toHaveCount(6);await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);if(width<=860)await page.keyboard.press('Escape');
   if(width<=860&&await page.getByRole('button',{name:'收起小瑜',exact:true}).isVisible())await page.getByRole('button',{name:'收起小瑜',exact:true}).click();
   if(width>860&&!await page.locator('.cloud-assistant').isVisible())await page.getByRole('button',{name:'小瑜',exact:true}).click();if(stage==='writing')await expect(page.locator('.writing-paper')).toBeVisible();if(stage==='layout'||stage==='export')await expect(page.getByRole('link',{name:'下载MD',exact:true})).toBeVisible();const geometry=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,headers:[...document.querySelectorAll('.cloud-header,.cloud-assistant>header,.tender-context')].map(e=>e.getBoundingClientRect().height),underlines:[...document.querySelectorAll('a')].filter(e=>getComputedStyle(e).textDecorationLine.includes('underline')).length,main:document.querySelector('main')?.getBoundingClientRect().width??0}));
   assert(geometry.document<=geometry.viewport,JSON.stringify({stage,width,...geometry}));assert(geometry.headers.every(h=>h===48),JSON.stringify({stage,width,...geometry}));assert.equal(geometry.underlines,0);assert(geometry.main>=Math.min(280,width-32),JSON.stringify(geometry));
   stageAudit.push({stage,width,...geometry});await page.screenshot({path:path.join(evidence,'business-'+stage+'-'+width+'.png')});
  }
 }
 fs.writeFileSync(path.join(evidence,'business-stage-audit.json'),JSON.stringify(stageAudit,null,2));cases.push('B66-six-business-stages-and-existing-results-remain-usable-at-five-widths-with-consistent48px-context-and-full-item-links');

 assert.equal(errors.length,0,errors.join('\n'));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({schema:'jadera-business-browser/1',cases,viewports:[363,760,1046,1366,1655],stages:6,screens:30,fixtureModelRequests:requests.size,realModelRequests:0,errors},null,2));console.log(JSON.stringify({status:'passed',screens:30,realModelRequests:0}));
}catch(error){await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});console.error(JSON.stringify({url:page.url(),alerts:await page.getByRole('alert').allTextContents()}));throw error;}
finally{release();await context.close();await browser.close();if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}logs.end();capabilities.closeAllConnections();await new Promise<void>(r=>capabilities.close(()=>r()));await redis.quit();await resp?.close();await auth.close();await env.close();}
