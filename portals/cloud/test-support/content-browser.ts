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
import {r31Environment,cmd} from '../../../agent-server/test-support/r31-fixtures.mjs';
import {createExecutionArtifactStore} from '../../../agent-server/dist/execution/artifacts.js';
import {createWritingService} from '../../../agent-server/dist/writing/service.js';
import {syntheticServices} from '../../../agent-server/test-support/r33-fixtures.mjs';
import {collaborationSources,collaborationResponse} from '../../../agent-server/test-support/collaboration-fixtures.mjs';
import {writingServices} from '../../../agent-server/test-support/r34-fixtures.mjs';

const evidence=path.resolve('../../out/content-evidence/browser');fs.mkdirSync(evidence,{recursive:true});
const sourceDocument=Buffer.from('synthetic binary tender');
const env=await r31Environment(),fixture=await env.fixture(),setup=await fixture.setup();setup.version.requirements.targetPages=4;setup.files=[{...await fixture.upload(sourceDocument,'Content-browser.docx'),purpose:'main'}];const project=await fixture.start(setup);
if(env.cluster.ownedCluster){await env.admin.query("ALTER SYSTEM SET log_error_verbosity='verbose'");await env.admin.query('SELECT pg_reload_conf()');}
const postgresFailureCodes=async()=>{if(!env.cluster.ownedCluster)return [];const data=(await env.admin.query('SHOW data_directory')).rows[0].data_directory,log=fs.readFileSync(path.join(data,'../postgres.log'),'utf8');return log.split('\n').filter(line=>/(?:ERROR|FATAL):/.test(line)).map(line=>line.match(/(?:ERROR|FATAL):\s+([A-Z0-9]{5}):/)?.[1]??'unclassified');};
const auth=await oidcFixture(fixture.binding),resp=process.env.R31_REDIS_URL?null:await localResp(),redisUrl=process.env.R31_REDIS_URL??resp!.url,redis=new Redis(redisUrl);
const contentWakeCount=async()=>(await redis.smembers('jadera:cloud:content-wake')).length;
const port=await new Promise<number>(r=>{const server=net.createServer();server.listen(0,'127.0.0.1',()=>{const port=(server.address() as net.AddressInfo).port;server.close(()=>r(port));});}),origin='http://127.0.0.1:'+port;
const tender=syntheticServices(),writing=writingServices({evidence:true}),requests=new Set<string>();const parserCalls:string[]=[];let release!:()=>void,held=false;const gate=new Promise<void>(r=>{release=r;});
const capabilities=http.createServer(async(req,res)=>{try{let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);
 if(req.url==='/v1/mcp'){
  const claims=JSON.parse(Buffer.from(req.headers.authorization!.split('.')[1]!,'base64url').toString());
  assert.equal(claims.aud,'runos');assert.equal(claims.act.sub,'jadera');assert.equal(claims.workspace_id,fixture.binding.workspaceId);
  const {name,arguments:args}=body.params;
  assert.equal(args.capability_id,'markitdown.document-to-markdown');assert.equal(args.version,'1.0.0');parserCalls.push(name);
  let structuredContent;
  if(name==='runos_resolve'){
   structuredContent={capability_id:args.capability_id,version:args.version,contract:{operations:[{
    operation:'convert_to_markdown',interactionMode:'sync',riskLevel:'read',
    inputSchema:{type:'object',required:['uri'],properties:{uri:{type:'string',description:'data:, http:, https: or file: URI of the document to convert'}},additionalProperties:false},
    outputSchema:{type:'object'},
   }]}};
  }else{
   assert.equal(name,'runos_invoke');assert.equal(args.operation,'convert_to_markdown');
   assert.equal(args.arguments.uri,'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,'+sourceDocument.toString('base64'));
   structuredContent={markdown:'必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。',_meta:{vxture:{version_resolved:'1.0.0',call_id:'synthetic-runos-receipt'}}};
  }
  res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({jsonrpc:'2.0',id:body.id,result:{structuredContent}}));
 }
 assert.equal(req.url,'/v1/chat');assert.equal(body.tenantId,fixture.binding.tenantId);assert(!requests.has(body.requestId),'No duplicate model transport');requests.add(body.requestId);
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
const child=spawn(process.execPath,process.platform==='win32'?['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)]:[standalone],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',JADERA_CLOUD_TENDER_WORKER_ENABLED:'true',JADERA_CLOUD_DELIVERY_WORKER_ENABLED:'true',JADERA_CLOUD_ATLAS_ORIGIN:capabilityOrigin,JADERA_CLOUD_RUNOS_ORIGIN:capabilityOrigin,JADERA_CLOUD_AI_ENDPOINT:'fixture',JADERA_CLOUD_AI_POLICY_REVISION:'fixture-1',JADERA_CLOUD_AI_COST_POLICY:JSON.stringify({revision:'fixture-1',validUntil:new Date(Date.now()+3600000).toISOString(),inputPerMillion:0,outputPerMillion:0,maxTotalCny:0,contentBudget:{calls:40,input:1000000,output:100000,providers:{atlas:39,runos:1}},writingBudget:{calls:20,input:1000000,output:32000,providers:{atlas:20,runos:0}}}),JADERA_CLOUD_ORIGIN:origin,JADERA_CLOUD_ISSUER:auth.origin,JADERA_CLOUD_PLATFORM_ORIGIN:auth.origin,JADERA_CLOUD_CLIENT_SECRET:auth.secret,JADERA_CLOUD_PRODUCT_ID:fixture.binding.productId,JADERA_CLOUD_REDIS_URL:redisUrl,JADERA_CLOUD_SESSION_KEY:randomBytes(32).toString('hex'),JADERA_CLOUD_DATABASE_URL:fixture.serviceUrl,JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({region:'oss-cn-beijing',bucket:'r13-test-only',prefix:'r13-acceptance/fixture/',fixtureOrigin:fixture.oss.origin,credentials:{accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential'}})}});
child.stdout.pipe(logs);child.stderr.pipe(logs);
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{})}),context=await browser.newContext({viewport:{width:1655,height:881}}),errors:string[]=[],cases:string[]=[];let page=await context.newPage();context.setDefaultTimeout(20000);context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));page.on('pageerror',e=>errors.push(e.message));
const base='projects/'+project.projectId+'/versions/'+project.versionId,analysis='/'+base+'/analysis';
const read=async()=>{const response=await context.request.get(origin+'/api/jadera/'+base+'/content');assert.equal(response.status(),200,await response.text());return response.json();};
// Synthetic owned-cluster diagnostics only. Never include auth grants, token
// references or provider bodies, and never replace the original assertion.
async function recordExecutionFailure(projectId:string){
 try{
  const runs=(await env.admin.query("SELECT r.id,r.content_parent_run_id,r.current_plan_revision_id,r.active_slot,r.desired_state,r.observed_state,r.control_reason,g.target->>'name' AS target FROM execution.runs r JOIN execution.goals g ON g.id=r.goal_id WHERE r.project_id=$1",[projectId])).rows;
  const ids=runs.map(r=>r.id);
  const steps=(await env.admin.query('SELECT id,run_id,plan_revision_id,step_no,status,current_attempt_id FROM execution.steps WHERE run_id=ANY($1::uuid[])',[ids])).rows;
  const attempts=(await env.admin.query('SELECT id,run_id,step_id,dispatch_state,outcome,error_code FROM execution.attempts WHERE run_id=ANY($1::uuid[])',[ids])).rows;
  const calls=(await env.admin.query('SELECT id,run_id,status FROM execution.provider_calls WHERE run_id=ANY($1::uuid[])',[ids])).rows;
  const wakeCount=await contentWakeCount();
  fs.writeFileSync(path.join(evidence,'failure-execution-chain.json'),JSON.stringify({runs,steps,attempts,calls,wakeCount},null,2)+'\n');
 }catch{console.error('CONTENT_EXECUTION_DIAGNOSTIC_UNAVAILABLE');}
}
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 await page.goto(origin+'/projects');await page.getByRole('link',{name:'登录工作空间',exact:true}).click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();
 await page.goto(origin+analysis);await expect(page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true})).toBeEnabled();await page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true}).click();
 await expect(page.locator('.cloud-assistant .content-progress')).toBeVisible();await expect.poll(()=>requests.size,{timeout:30000}).toBe(1);await expect(page.locator('.content-controller .content-live-counts')).toBeVisible({timeout:20000});
 await expect.poll(async()=>Number((await page.locator('.content-controller .content-live-counts b').nth(1).innerText()).replaceAll(',','')),{timeout:20000}).toBeGreaterThan(0);
 await page.getByRole('button',{name:'整版任务更多操作',exact:true}).click();await expect(page.getByRole('menuitem',{name:'取消整版任务',exact:true})).toBeEnabled();await page.keyboard.press('Escape');
 await expect(page.locator('main .tender-progress')).toHaveCount(0);await expect(page.locator('main .tender-actions')).toHaveCount(0);await expect(page.getByRole('navigation',{name:'编制流程'}).locator('[data-workflow-stage] a')).toHaveCount(6);
 await expect(page.getByRole('button',{name:'交给小瑜',exact:true})).toHaveCount(0);
 for(const width of [1366,1046]){
  await page.setViewportSize({width,height:881});
  await expect.poll(async()=> (await page.locator('.content-controller .content-progress-title strong').boundingBox())?.height??Infinity).toBeLessThan(40);
  await expect.poll(async()=> (await page.locator('.content-controller .content-progress').boundingBox())?.width??0).toBeGreaterThan(300);
  await expect.poll(async()=> (await page.locator('.tender-scroll').boundingBox())?.height??0).toBeGreaterThan(500);
 }
 await page.setViewportSize({width:1655,height:881});
 await page.screenshot({path:path.join(evidence,'content-running-wide.png'),fullPage:true});cases.push('One action starts the durable goal and opens Xiaoyu with real stream counters');
 const runningGoal=(await read()).execution.runId;
 await page.locator('.cloud-header').getByRole('link',{name:'标书项目',exact:true}).click();await expect(page.locator('.cloud-assistant .content-progress')).toBeVisible();await page.close();release();
 // The authenticated content endpoint can wake the runner. Observe durable state without calling it.
 await expect.poll(async()=>{
  const {rows}=await env.admin.query('SELECT observed_state FROM execution.runs WHERE id=$1 AND project_id=$2',[runningGoal,project.projectId]);
  return rows[0]?.observed_state;
 },{timeout:120000,intervals:[1000]}).toBe('succeeded');
 assert.equal(requests.size,5);cases.push('Leaving and closing the execution page does not stop the server workflow or duplicate calls');
 assert.deepEqual(parserCalls,['runos_resolve','runos_invoke']);
 cases.push('A Jadera subscription parses the binary tender through Runos without a local pricing field');
 page=await context.newPage();await page.goto(origin+'/'+base+'/export');await expect(page.locator('.content-controller')).toContainText('内容稿已完成');await expect(page.getByRole('link',{name:'下载MD',exact:true})).toBeVisible();
 await expect(page.locator('.delivery-output').getByText('内容校核稿',{exact:true})).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'下载MD',exact:true}).click()]);const saved=path.join(evidence,'browser-output.md');await download.saveAs(saved);const bytes=fs.readFileSync(saved),view=await read();assert.equal(createHash('sha256').update(bytes).digest('hex'),view.deliveries[0].entries[0].hash);assert.match(bytes.toString('utf8'),/^> 内容校核稿：/m);assert(bytes.toString('utf8').includes('引用依据'));cases.push('Reload displays the same goal and the reviewed Markdown matches its immutable manifest');
 await page.getByRole('link',{name:'浏览MD',exact:true}).click();await expect(page.getByRole('link',{name:'返回编制环节',exact:true})).toHaveAttribute('href','/'+base+'/export');await page.getByRole('link',{name:'返回编制环节',exact:true}).click();await expect(page.locator('.content-controller')).toContainText('内容稿已完成');cases.push('Reading the generated file returns to its originating version stage');
 for(const stage of ['analysis','requirements','planning','writing','layout','export']){await page.getByRole('navigation',{name:'编制流程'}).getByRole('link',{name:({analysis:'招标解读',requirements:'需求确认',planning:'编制规划',writing:'正文编写',layout:'成果排版',export:'成果导出'} as Record<string,string>)[stage]}).click();await expect(page).toHaveURL(new RegExp('/'+stage+'$'));await expect(page.getByRole('navigation',{name:'编制流程'}).locator('[aria-current="page"]')).toContainText(({analysis:'招标解读',requirements:'需求确认',planning:'编制规划',writing:'正文编写',layout:'成果排版',export:'成果导出'} as Record<string,string>)[stage]);}
 cases.push('Six business stages retain one navigation and a single parent control surface');
 await page.goto(origin+'/'+base+'/writing');await expect(page.locator('.writing-paper')).toBeVisible();await page.getByRole('button',{name:'依据',exact:true}).click();await expect(page.getByRole('dialog',{name:'正文辅助'})).toBeVisible();await expect(page.locator('.writing-context')).toContainText('招标依据');await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'依据',exact:true})).toBeFocused();cases.push('Writing evidence opens next to the manuscript and returns keyboard focus without losing the page');
 await page.setViewportSize({width:760,height:881});await expect(page.getByRole('dialog',{name:'小瑜智能协作'})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'小瑜',exact:true})).toBeFocused();await page.getByRole('button',{name:'展开导航',exact:true}).click();await expect(page.getByRole('dialog',{name:'工作空间导航'})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'展开导航',exact:true})).toBeFocused();
 await page.getByRole('button',{name:'展开导航',exact:true}).click();await page.getByRole('dialog',{name:'工作空间导航'}).getByRole('link',{name:'标书项目',exact:true}).click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'小瑜',exact:true}).click();await expect(page.getByRole('dialog',{name:'小瑜智能协作'})).toContainText('内容稿已完成');await page.keyboard.press('Escape');cases.push('Narrow navigation and Xiaoyu use accessible drawers with Escape, focus return and real route selection');
 await page.setViewportSize({width:1655,height:881});await page.goto(origin+'/'+base+'/export');await page.getByRole('button',{name:'小瑜',exact:true}).click();
 await page.route('**/api/jadera/**/content',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'连接测试中断'}})}));await expect(page.locator('.content-controller')).toContainText('保留上次进展',{timeout:10000});await expect(page.locator('.content-controller')).toContainText('内容稿已完成');cases.push('A failed poll retains the previous nonzero snapshot and clearly marks it stale');await page.unroute('**/api/jadera/**/content');
 for(const width of [1655,1046]){await page.setViewportSize({width,height:881});await expect.poll(()=>page.evaluate(()=>{const nav=document.querySelector('.cloud-nav')!.getBoundingClientRect(),main=document.querySelector('.cloud-main')!.getBoundingClientRect();return Math.abs(nav.right-main.left)<1;})).toBe(true);await page.screenshot({path:path.join(evidence,'content-complete-'+width+'.png'),fullPage:true});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);}cases.push('Wide and narrow layout preserve the shared header and show both panels without horizontal overflow');
 const mixedSource='必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。\n须提供营业执照复印件';
 const mixedSetup=await fixture.setup();mixedSetup.version.bidder='合成测试企业';mixedSetup.version.requirements.targetPages=4;mixedSetup.files=[{...await fixture.upload(mixedSource,'Mixed-product-flow.md'),purpose:'main'}];const mixed=await fixture.start(mixedSetup),mixedBase='projects/'+mixed.projectId+'/versions/'+mixed.versionId;
 await page.goto(origin+'/'+mixedBase+'/analysis');await page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true}).click();
 await expect.poll(async()=>{const r=await context.request.get(origin+'/api/jadera/'+mixedBase+'/content');return (await r.json()).execution?.state;},{timeout:120000,intervals:[1000]}).toBe('needs_input');
 const readPartial=async()=>{const r=await context.request.get(origin+'/api/jadera/'+mixedBase+'/content');assert.equal(r.status(),200);return r.json();};
 await page.goto(origin+'/'+mixedBase+'/export');
 const currentDraft=page.getByRole('button',{name:'生成 Markdown 草稿',exact:true});
 const currentDownload=page.locator('.delivery-output[data-state="draft"]').getByRole('link',{name:'下载MD',exact:true});
 await expect(currentDownload).toBeVisible({timeout:20000});
 const partialBefore=await readPartial(),partialCalls=requests.size,priorReceipts=partialBefore.deliveries.map((d:{id:string})=>d.id);
 const draftStart=origin+'/api/jadera/'+mixedBase+'/delivery/start';
 // Advance the tender snapshot after preflight, before the first assembly command.
 await page.route(draftStart,async route=>{
  const advanced=await env.admin.query('UPDATE proposal.tender_workflows SET revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',[mixed.projectId,mixed.versionId]);
  assert.equal(advanced.rowCount,1);
  await route.continue();
 },{times:1});
 const firstDraft=page.waitForResponse(r=>r.url()===draftStart&&r.status()===409);
 const nextDraft=page.waitForResponse(r=>r.url()===draftStart&&r.ok(),{timeout:10000});
 await expect(currentDraft).toBeEnabled({timeout:20000});
 await currentDraft.click();
 const rejectedDraft=await firstDraft;
 assert.equal((await rejectedDraft.json()).error.code,'INPUT_STALE');
 const acceptedDraft=await nextDraft;
 assert.notEqual(acceptedDraft.request().postDataJSON().payload.fingerprint,rejectedDraft.request().postDataJSON().payload.fingerprint);
 const {runId:draftRunId}=await acceptedDraft.json();
 assert(draftRunId);
 await expect.poll(async()=> (await readPartial()).deliveries.find((d:{runId:string})=>d.runId===draftRunId)?.status,{timeout:20000}).toBe('draft');
 const partialAfter=await readPartial();
 const freshDraft=partialAfter.deliveries.find((d:{runId:string})=>d.runId===draftRunId);
 assert(freshDraft&&!priorReceipts.includes(freshDraft.id));
 assert.equal(partialAfter.deliveries.length,priorReceipts.length+1);
 await expect(currentDownload).toHaveAttribute('href','/api/jadera/'+mixedBase+'/delivery/'+freshDraft.id+'/downloads/md');
 const [partialDownload]=await Promise.all([page.waitForEvent('download'),currentDownload.click()]);
 const partialFile=path.join(evidence,'updated-partial-output.md');
 await partialDownload.saveAs(partialFile);
 const partialMarkdown=fs.readFileSync(partialFile);
 assert.equal(createHash('sha256').update(partialMarkdown).digest('hex'),freshDraft.entries[0].hash);
 assert.match(partialMarkdown.toString('utf8'),/交付实施方案及对应核验记录/);
 assert.match(partialMarkdown.toString('utf8'),/缺少正文：资格证明/);
 assert.equal(partialAfter.execution.runId,partialBefore.execution.runId);
 assert.equal(partialAfter.execution.state,'needs_input');
 assert.equal(requests.size,partialCalls);
 assert(partialAfter.deliveries.every((d:{status:string})=>d.status!=='ready'));
 assert(priorReceipts.every((id:string)=>partialAfter.deliveries.some((d:{id:string})=>d.id===id)));
 cases.push('One draft action recovers a stale snapshot, downloads the updated adopted text and keeps the same waiting goal');

 // Invalidate the current authenticated session while leaving the export page open.
 const sessionLost=await context.request.post(origin+'/auth/logout',{headers:{origin}});
 assert.equal(sessionLost.status(),200);
 const reauthorize=page.locator('.content-controller').getByRole('link',{name:'重新登录并返回编制',exact:true});
 await expect(reauthorize).toBeVisible();
 await expect(page.locator('.content-controller')).toContainText('保留上次进展');
 await expect(page.locator('.content-controller').getByRole('button',{name:'继续整版任务',exact:true})).toHaveCount(0);
 assert.equal(new URL(await reauthorize.getAttribute('href')??'/',origin).searchParams.get('returnTo'),'/'+mixedBase+'/export');
 await reauthorize.click();
 await expect(page).toHaveURL(origin+'/'+mixedBase+'/export');
 await expect.poll(async()=> (await readPartial()).execution.runId).toBe(partialAfter.execution.runId);
 await expect(page.locator('.delivery-output[data-state="draft"]').getByRole('link',{name:'下载MD',exact:true}).first()).toBeVisible();
 const afterLogin=await readPartial();
 assert.equal(afterLogin.execution.state,'needs_input');
 assert.equal(requests.size,partialCalls);
 assert.deepEqual(afterLogin.deliveries.map((d:{id:string})=>d.id),partialAfter.deliveries.map((d:{id:string})=>d.id));
 cases.push('Losing the authenticated session preserves progress and signing in returns to the same goal and draft');

 const expiredDownload=origin+'/api/jadera/'+mixedBase+'/delivery/'+freshDraft.id+'/downloads/md';
 assert.equal((await context.request.post(origin+'/auth/logout',{headers:{origin}})).status(),200);
 assert.equal((await context.request.get(expiredDownload)).status(),401);
 assert.equal((await context.request.head(expiredDownload)).status(),401);
 const [continuedDownload]=await Promise.all([page.waitForEvent('download',{timeout:12000}),currentDownload.click()]);
 const continuedFile=path.join(evidence,'download-after-sign-in.md');
 await continuedDownload.saveAs(continuedFile);
 assert.deepEqual(fs.readFileSync(continuedFile),partialMarkdown);
 assert.equal((await readPartial()).execution.runId,partialAfter.execution.runId);
 assert.equal(requests.size,partialCalls);
 cases.push('A delivery link restores sign-in and downloads the exact previously selected Markdown');

 await page.goto(origin+'/'+mixedBase+'/analysis');
 const restoreAssistant=page.getByRole('button',{name:/查看详细进展/});
 if(!(await page.locator('.content-request-list').isVisible()))await restoreAssistant.click();
 await expect(page.locator('.content-request-list')).toContainText('资格证明');await page.locator('.content-request-list').getByRole('link',{name:'关联已采用资料',exact:true}).click();await expect(page.getByRole('dialog',{name:'正文辅助'})).toBeVisible();await expect(page.getByRole('dialog',{name:'正文辅助'})).toContainText('确认企业事实或授权承诺');await expect(page).toHaveURL(/unit=qualification-u0/);
 await page.getByRole('dialog',{name:'正文辅助'}).getByRole('link',{name:'添加本版资料',exact:true}).click();await expect(page.getByRole('button',{name:'添加企业资料',exact:true})).toBeVisible();await page.screenshot({path:path.join(evidence,'human-material-destination.png'),fullPage:true});cases.push('Missing proof groups one human request, keeps technical output and opens the exact chapter and version material upload');
 const mixedRead=async()=>{const r=await context.request.get(origin+'/api/jadera/'+mixedBase+'/content');assert.equal(r.status(),200);return r.json();},waitingRoot=(await mixedRead()).execution.runId,callsBeforeProof=requests.size;
 const quote='合成测试企业营业执照为合成开发验收材料，仅用于验证交互流程。';
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'添加企业资料',exact:true}).click();await (await chooser).setFiles({name:'营业执照-合成验收.md',mimeType:'text/markdown',buffer:Buffer.from(quote)});
 await expect(page.getByText('有未保存的修改',{exact:true})).toBeVisible();await page.getByRole('tab',{name:'配置摘要'}).click();await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.getByRole('button',{name:'确认保存变更',exact:true}).click();
 await expect(page).toHaveURL(/writing\?focus=facts&unit=qualification-u0/);await expect(page.getByRole('dialog',{name:'正文辅助'})).toBeVisible();
 const uploaded=await mixedRead();assert.equal(uploaded.execution.runId,waitingRoot);assert.equal(uploaded.execution.state,'needs_input');assert.equal(uploaded.evidenceRequests.length,1);assert.equal(requests.size,callsBeforeProof);cases.push('Uploading and saving material returns to the same fact task and does not pretend evidence is confirmed');
 await page.getByRole('combobox',{name:'事实材料',exact:true}).selectOption({label:'营业执照-合成验收.md'});await page.getByRole('checkbox',{name:'事实关联：须提供营业执照复印件',exact:true}).check();await page.getByRole('textbox',{name:'准确原句',exact:true}).fill('原件中不存在的合成声明');await page.getByRole('button',{name:'确认用于当前章节',exact:true}).click();await expect(page.getByRole('dialog',{name:'正文辅助'}).getByRole('alert')).toContainText('命令格式');assert.equal((await mixedRead()).evidenceRequests.length,1);assert.equal(requests.size,callsBeforeProof);
 await page.getByRole('textbox',{name:'准确原句',exact:true}).fill(quote);await page.getByRole('button',{name:'确认用于当前章节',exact:true}).click();await page.getByRole('button',{name:'关闭正文辅助',exact:true}).click();
 await expect.poll(async()=>(await mixedRead()).execution?.state,{timeout:120000,intervals:[1000]}).toBe('succeeded');const completedProof=await mixedRead();assert.equal(completedProof.execution.runId,waitingRoot);assert.equal(completedProof.evidenceRequests.length,0);assert.equal(requests.size-callsBeforeProof,3);
 await expect(page.locator('.content-controller')).toContainText('内容稿已完成');await page.screenshot({path:path.join(evidence,'human-evidence-resumed.png'),fullPage:true});cases.push('Exact fact confirmation automatically continues the original authorized goal, keeps technical work and delivers MD');

 // A recorded fact becomes eligible while there is no session in the wake index.
 const reconnectSetup=await fixture.setup();
 reconnectSetup.version={...mixedSetup.version};
 const reconnectProof=await fixture.upload(quote,'Reconnection-proof.md','asset');
 reconnectSetup.files=[{...await fixture.upload(mixedSource,'Reconnection-source.md'),purpose:'main'},{...reconnectProof,purpose:'asset'}];
 const reconnect=await fixture.start(reconnectSetup);
 const reconnectBase='projects/'+reconnect.projectId+'/versions/'+reconnect.versionId;
 const reconnectContent=origin+'/api/jadera/'+reconnectBase+'/content';
 const versionPath='/'+reconnectBase+'/export';
 const readReconnect=async()=>{
  const response=await context.request.get(reconnectContent);
  assert.equal(response.status(),200);
  return response.json();
 };
 await page.goto(origin+'/'+reconnectBase+'/analysis');
 // A full document navigation cancels in-flight browser requests. The recovery
 // scenario starts only after the server has durably accepted this exact run.
 const reconnectAccepted=page.waitForResponse(response=>response.url()===reconnectContent+'/start'&&response.request().method()==='POST');
 await page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true}).click();
 const reconnectStart=await reconnectAccepted;assert.equal(reconnectStart.status(),200,await reconnectStart.text());
 const reconnectRun=(await reconnectStart.json()).runId;assert(reconnectRun);
 await page.goto(origin+versionPath);
 await expect(page.locator('.delivery-output[data-state="draft"]').getByRole('link',{name:'下载MD',exact:true}).first()).toBeVisible({timeout:120000});
 const parked=await readReconnect();
 assert.equal(parked.execution.runId,reconnectRun);
 assert.equal(parked.execution.state,'needs_input');
 const proofRequest=parked.evidenceRequests.find((r:{kind:string})=>r.kind==='qualification');
 assert(proofRequest);
 const priorDrafts=new Set(parked.deliveries.map((d:{id:string})=>d.id));
 const callsBeforeReconnect=requests.size;
 const readChapter=async()=> (await env.admin.query(`SELECT c.current_revision_id FROM proposal.writing_bindings b
   JOIN proposal.chapters c ON c.id=b.chapter_id WHERE b.project_id=$1 AND b.compilation_version_id=$2 AND b.logical_key='implementation'`,
  [reconnect.projectId,reconnect.versionId])).rows[0]?.current_revision_id;
 const technicalRevision=await readChapter();
 assert(technicalRevision);
 assert.equal((await context.request.post(origin+'/auth/logout',{headers:{origin}})).status(),200);
 const signIn=page.locator('.content-controller').getByRole('link',{name:'重新登录并返回编制',exact:true});
 await expect(signIn).toBeVisible();
 await expect.poll(contentWakeCount).toBe(0);
 const parkedChild=parked.childExecution?.runId;
 assert(parkedChild);
 const runIds=[parked.execution.runId,parkedChild];
 const readGrants=async()=> (await env.admin.query(`SELECT r.id AS run_id,a.id,a.expires_at>clock_timestamp() AS unexpired,
   a.subject_kind,a.subject_ref,a.resources FROM execution.runs r JOIN execution.goals g ON g.id=r.goal_id
   JOIN execution.authorizations a ON a.id=g.authorization_id WHERE r.id=ANY($1::uuid[]) ORDER BY r.id`,[runIds])).rows;
 // Simulate the original session and both persisted execution grants expiring while parked.
 const expired=await env.admin.query(`WITH expired_grants AS (
   INSERT INTO execution.authorizations (tenant_id,workspace_id,product_id,org_id,project_id,goal_id,
     subject_kind,subject_ref,requested_by_kind,requested_by_ref,actions,resources,policy_revision,expires_at)
   SELECT a.tenant_id,a.workspace_id,a.product_id,a.org_id,a.project_id,a.goal_id,
     a.subject_kind,a.subject_ref,a.requested_by_kind,a.requested_by_ref,a.actions,a.resources,a.policy_revision,clock_timestamp()
   FROM execution.runs r JOIN execution.goals g ON g.id=r.goal_id
   JOIN execution.authorizations a ON a.id=g.authorization_id WHERE r.id=ANY($1::uuid[]) RETURNING id,goal_id
 ) UPDATE execution.goals g SET authorization_id=a.id,revision=g.revision+1
   FROM expired_grants a WHERE g.id=a.goal_id`,[runIds]);
 assert.equal(expired.rowCount,2);
 const priorGrants=await readGrants();
 assert.equal(priorGrants.length,2);
 assert(priorGrants.every(grant=>!grant.unexpired));
 const writingService=createWritingService(fixture.persistence,createExecutionArtifactStore(fixture.files),fixture.files);
 const freshScope=await fixture.getScope(),beforeFact=await writingService.state(freshScope,reconnect.projectId,reconnect.versionId);
 assert(beforeFact.workflow);
 await writingService.fact(freshScope,reconnect.projectId,reconnect.versionId,cmd({fileVersionId:reconnectProof.fileVersionId,kind:'enterprise',
  subject:reconnectSetup.version.bidder,quote,requirements:proofRequest.requirements,validUntil:null},beforeFact.workflow.rev));
 assert.equal((await context.request.get(reconnectContent)).status(),401);
 assert.equal(await contentWakeCount(),0);
 assert.equal(requests.size,callsBeforeReconnect);
 assert.deepEqual(await readGrants(),priorGrants);

 await signIn.click();
 await expect(page).toHaveURL(origin+versionPath);
 await expect(page.locator('.content-controller')).toContainText('内容稿已完成',{timeout:120000});
 const resumed=await readReconnect();
 assert.equal(resumed.execution.runId,parked.execution.runId);
 const renewedGrants=await readGrants();
 assert.deepEqual(renewedGrants.map(({id,unexpired,...grant})=>grant),priorGrants.map(({id,unexpired,...grant})=>grant));
 assert(renewedGrants.every((grant,index)=>grant.unexpired&&grant.id!==priorGrants[index].id));
 assert.equal(await readChapter(),technicalRevision);
 assert.equal(requests.size-callsBeforeReconnect,3);
 assert([...priorDrafts].every(id=>resumed.deliveries.some((d:{id:string})=>d.id===id)));
 const currentResult=resumed.deliveries.find((d:{id:string;status:string})=>d.status==='draft'&&!priorDrafts.has(d.id));
 assert(currentResult);
 const completedLink=page.locator('.delivery-output[data-state="draft"]').getByRole('link',{name:'下载MD',exact:true}).first();
 await expect(completedLink).toHaveAttribute('href','/api/jadera/'+reconnectBase+'/delivery/'+currentResult.id+'/downloads/md');
 const [reconnectedDownload]=await Promise.all([page.waitForEvent('download'),completedLink.click()]);
 const reconnectedFile=path.join(evidence,'reconnected-output.md');
 await reconnectedDownload.saveAs(reconnectedFile);
 const verifiedMarkdown=fs.readFileSync(reconnectedFile);
 assert.equal(createHash('sha256').update(verifiedMarkdown).digest('hex'),currentResult.entries[0].hash);
 assert.match(verifiedMarkdown.toString('utf8'),/营业执照为合成开发验收材料/);
 cases.push('Signing back in renews both expired grants, wakes the original goal and downloads a new verified Markdown');

 const allSetup=await fixture.setup();allSetup.version.bidder='合成测试企业';allSetup.version.requirements.targetPages=8;allSetup.files=[{...await fixture.upload(collaborationSources.materials,'Multi-materials-source.md'),purpose:'main'}];
 const multi=await fixture.start(allSetup),multiBase='projects/'+multi.projectId+'/versions/'+multi.versionId,multiRead=async()=>{const r=await context.request.get(origin+'/api/jadera/'+multiBase+'/content');const body=await r.json();assert.equal(r.status(),200,JSON.stringify(body));return body;};
 await page.goto(origin+'/'+multiBase+'/analysis');await page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true}).click();await expect.poll(async()=>(await multiRead()).execution?.state,{timeout:120000,intervals:[1000]}).toBe('needs_input');
 const multiRoot=(await multiRead()).execution.runId;assert.equal((await multiRead()).evidenceRequests.length,3);await page.screenshot({path:path.join(evidence,'multiple-material-requests.png'),fullPage:true});
 const proofs=[{kind:'qualification',text:'须提供营业执照复印件',quote:'合成测试企业持有营业执照，仅用于验收。'},{kind:'performance',text:'须提供类似项目业绩合同复印件',quote:'合成测试企业已完成类似项目并保留合同，仅用于验收。'},{kind:'price',text:'须提交投标报价表',quote:'合成测试企业本次投标报价100元，已授权，仅用于验收。'}];
 for(const [index,proof] of proofs.entries()){
  await page.goto(origin+'/'+multiBase+'/edit?focus=materials&unit='+proof.kind+'-u0');await expect(page.getByRole('button',{name:'添加企业资料',exact:true})).toBeVisible();const fileChooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'添加企业资料',exact:true}).click();await (await fileChooser).setFiles({name:proof.kind+'-proof.md',mimeType:'text/markdown',buffer:Buffer.from(proof.quote)});await expect(page.getByText('有未保存的修改',{exact:true})).toBeVisible();await page.getByRole('tab',{name:'配置摘要'}).click();await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.getByRole('button',{name:'确认保存变更',exact:true}).click();
  const helper=page.getByRole('dialog',{name:'正文辅助'});await expect(helper).toBeVisible();await helper.getByRole('combobox',{name:'事实材料',exact:true}).selectOption({label:proof.kind+'-proof.md'});if(proof.kind==='price')await helper.getByRole('combobox',{name:'事实内容类型',exact:true}).selectOption('commitment');await helper.getByRole('textbox',{name:'准确原句',exact:true}).fill(proof.quote);await expect(helper.getByRole('button',{name:'确认用于当前章节',exact:true})).toBeDisabled();await helper.getByRole('checkbox',{name:'事实关联：'+proof.text,exact:true}).check();
   await page.screenshot({path:path.join(evidence,'material-target-'+proof.kind+'.png'),fullPage:true});
   const factUrl=origin+'/api/jadera/'+multiBase+'/writing/fact';
   if(proof.kind==='performance'){
    // Reproduce a writing revision advance after the form submits, with all evidence unchanged.
    await page.route(factUrl,async route=>{
     await env.admin.query('UPDATE proposal.writing_workflows SET revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',[multi.projectId,multi.versionId]);
     await route.continue();
    },{times:1});
   }
   const firstFact=page.waitForResponse(r=>r.url()===factUrl&&r.request().method()==='POST');
   const confirmedFact=page.waitForResponse(r=>r.url()===factUrl&&r.request().method()==='POST'&&r.ok());
   await helper.getByRole('button',{name:'确认用于当前章节',exact:true}).click();
   const initialFact=await firstFact,confirmed=await confirmedFact;
   if(proof.kind==='performance'){
    assert.equal(initialFact.status(),409);
    assert.equal((await initialFact.json()).error.code,'REVISION_CONFLICT');
    const first=initialFact.request().postDataJSON(),retry=confirmed.request().postDataJSON();
    assert.deepEqual(retry.payload,first.payload);
    assert.notEqual(retry.expectedRevision,first.expectedRevision);
   }
   await page.getByRole('button',{name:'关闭正文辅助',exact:true}).click();
  await expect.poll(async()=>{const v=await multiRead();return index===2?v.execution?.state==='succeeded':v.execution?.state==='needs_input'&&v.evidenceRequests.length===2-index&&v.childExecution?.state==='needs_input';},{timeout:120000,intervals:[1000]}).toBe(true);
  const partial=await multiRead();assert.equal(partial.execution.runId,multiRoot);assert(!partial.evidenceRequests.some((r:{kind:string})=>r.kind===proof.kind));if(index<2)await expect(page.locator('.content-request-list article')).toHaveCount(2-index);
 }
 await expect(page.locator('.content-controller')).toContainText('内容稿已完成',{timeout:15000});await page.screenshot({path:path.join(evidence,'multiple-materials-complete.png'),fullPage:true});const directory=page.locator('.writing-directory');await directory.locator('summary').click();await directory.getByRole('button').filter({hasText:'实施方案'}).click();await expect(page.locator('.writing-toolbar')).toContainText('实施方案');await page.waitForResponse(r=>r.url().endsWith('/'+multiBase+'/writing')&&r.request().method()==='GET');await expect(page.locator('.writing-toolbar')).toContainText('实施方案');cases.push('Three explicitly scoped materials unlock only their dependent units and keep all remaining human requests visible');
 const choicesSetup=await fixture.setup();choicesSetup.version.requirements.targetPages=4;choicesSetup.files=[{...await fixture.upload(collaborationSources.choices,'Multi-choices-source.md'),purpose:'main'}];const choices=await fixture.start(choicesSetup),choicesBase='projects/'+choices.projectId+'/versions/'+choices.versionId,choicesRead=async()=>{const r=await context.request.get(origin+'/api/jadera/'+choicesBase+'/content');return r.json();};
 await page.goto(origin+'/'+choicesBase+'/analysis');await page.getByRole('button',{name:'交给小瑜 · 完成内容稿',exact:true}).click();await expect.poll(async()=>(await choicesRead()).execution?.state,{timeout:120000,intervals:[1000]}).toBe('needs_input');const choicesRoot=(await choicesRead()).execution.runId,choiceCalls=requests.size;
 await page.getByRole('navigation',{name:'编制流程'}).getByRole('link',{name:/需求确认/}).click();await expect(page).toHaveURL(/requirements$/);await expect(page.locator('.tender-context').first()).toContainText('需求确认');await page.getByRole('combobox',{name:'方案范围选择选择',exact:true}).selectOption('0');await page.getByRole('combobox',{name:'响应范围implementation',exact:true}).selectOption('included');await page.getByRole('textbox',{name:'方案范围选择补充说明',exact:true}).fill('明确范围一');const firstIssue=await page.locator('.tender-decision').filter({hasText:'方案范围选择'}).getAttribute('data-issue');await page.getByRole('combobox',{name:'验收方式选择选择',exact:true}).selectOption('0');await page.getByRole('combobox',{name:'响应范围acceptance',exact:true}).selectOption('included');await page.getByRole('textbox',{name:'验收方式选择补充说明',exact:true}).fill('明确方式一');
 console.log('CHOICE_EDIT_IDENTITIES',JSON.stringify({firstIssue,current:await page.locator('.tender-decision').filter({hasText:'方案范围选择'}).getAttribute('data-issue'),choice:await page.getByRole('combobox',{name:'方案范围选择选择',exact:true}).inputValue(),note:await page.getByRole('textbox',{name:'方案范围选择补充说明',exact:true}).inputValue()}));await expect(page.getByRole('combobox',{name:'方案范围选择选择',exact:true})).toHaveValue('0');await expect(page.getByRole('status').filter({hasText:'还有 2 项未保存'})).toBeVisible();await page.locator('.tender-decision').filter({hasText:'方案范围选择'}).getByRole('button',{name:'保存选择',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'还有 1 项未保存'})).toBeVisible();assert.equal(requests.size,choiceCalls);
 page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('navigation',{name:'编制流程'}).getByRole('link',{name:/编制规划/}).click();await expect(page).toHaveURL(/requirements$/);await expect(page.getByRole('textbox',{name:'验收方式选择补充说明',exact:true})).toHaveValue('明确方式一');await page.setViewportSize({width:1655,height:881});await page.getByRole('status').filter({hasText:'还有 1 项未保存'}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(evidence,'multiple-decisions-unsaved.png'),fullPage:true});
 await page.locator('.tender-decision').filter({hasText:'验收方式选择'}).getByRole('button',{name:'保存选择',exact:true}).click();await expect.poll(async()=>(await choicesRead()).execution?.state,{timeout:120000,intervals:[1000]}).toBe('succeeded');assert.equal((await choicesRead()).execution.runId,choicesRoot);await expect(page.getByRole('status').filter({hasText:'项未保存'})).toHaveCount(0);await page.screenshot({path:path.join(evidence,'multiple-decisions-complete.png'),fullPage:true});cases.push('Multiple explicit choices retain per-form unsaved input and automatically continue the original goal after all choices are saved');

 assert.equal((await fixture.files.read(fixture.scope,setup.files[0]!.fileVersionId)).sha256,createHash('sha256').update(sourceDocument).digest('hex'));assert.equal(errors.length,0,errors.join('\n'));const databaseErrors=await postgresFailureCodes();assert(databaseErrors.every(code=>code==='40P01'),JSON.stringify(databaseErrors));console.log('POSTGRES_FAILURE_CODES',JSON.stringify(databaseErrors));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({schema:'jadera-content-browser/1',cases,fixtureModelRequests:requests.size,realModelRequests:0,sourceUnchanged:true,errors},null,2)+'\n');console.log(JSON.stringify({passed:cases.length,fixtureModelRequests:requests.size,realModelRequests:0}));
}catch(error){const target=new URL(page.url()).pathname.match(/^\/projects\/([^/]+)\/versions\/([^/]+)/);if(target){await recordExecutionFailure(target[1]!);for(const name of ['content','writing']){const response=await context.request.get(origin+'/api/jadera/projects/'+target[1]+'/versions/'+target[2]+'/'+name);fs.writeFileSync(path.join(evidence,'failure-'+name+'.json'),await response.text());}}console.error('POSTGRES_FAILURE_CODES',JSON.stringify((await postgresFailureCodes()).slice(-20)));console.error('CONTENT_BROWSER_FAILURE',JSON.stringify({url:page.url(),cases,requests:requests.size,alerts:await page.getByRole('alert').allTextContents(),error:String(error)}));await page.screenshot({path:path.join(evidence,'failure.png'),fullPage:true}).catch(()=>{});throw error;}finally{release();await context.close();await browser.close();if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}logs.end();capabilities.closeAllConnections();await new Promise<void>(r=>capabilities.close(()=>r()));await redis.quit();await resp?.close();await auth.close();await env.close();}
