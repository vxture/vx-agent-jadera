import assert from 'node:assert/strict';
import http from 'node:http';
import {writingFixture,writingServices} from '../../../agent-server/test-support/r34-fixtures.mjs';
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

const evidence=path.resolve('../../out/r34-evidence/browser');fs.mkdirSync(evidence,{recursive:true});
const env=await r31Environment(),fixture=await writingFixture(env);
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
const serviceFlags:{duplicates?:boolean}={};const services=writingServices(serviceFlags),capabilities=http.createServer(async(req,res)=>{try{let raw='';for await(const c of req)raw+=c;const body=JSON.parse(raw);assert.equal(req.url,'/v1/chat');assert.equal(body.tenantId,fixture.binding.tenantId);assert([1024,2048].includes(body.maxTokens));assert.equal(body.thinking,'off');assert.equal(body.usageType,'normal');assert(req.headers.authorization?.startsWith('Bearer '));
res.writeHead(200,{'content-type':'text/event-stream'});const event=(v:unknown)=>res.write('data: '+JSON.stringify(v)+'\n\n');
const answer=await services.atlas(body,async()=>{event({type:'reasoning',delta:'仅计数的测试输出'});},new AbortController().signal);
event({type:'text',delta:answer.message.content});if(hold){hold=false;await held;}
event({type:'done',modelCode:'fixture',finishReason:'stop',usage:answer.usage});res.end('data: [DONE]\n\n');
}catch(error){fs.writeFileSync(path.join(evidence,'fixture-error.json'),JSON.stringify({name:(error as Error).name,message:(error as Error).message}));res.writeHead(500);res.end();}});await new Promise<void>(r=>capabilities.listen(0,'127.0.0.1',r));const capabilityOrigin='http://127.0.0.1:'+(capabilities.address() as net.AddressInfo).port;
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
// An expired encryption family must not block other protected wake records.
const staleWake='r34-old-key-'+randomUUID();await createVault(redis,randomBytes(32),'jadera:cloud:').put('tender-wake',staleWake,{reference:'old-fixture-session'},60);await redis.sadd('jadera:cloud:tender-wake',staleWake);
const json=async(resource:string,body?:unknown)=>{const response=await context.request.fetch(origin+'/api/jadera/'+resource,{method:body===undefined?'GET':'POST',headers:{origin},...(body===undefined?{}:{data:body})});assert.equal(response.status(),200,await response.text());return response.json();};
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 await page.goto(origin+'/projects');await page.getByRole('link',{name:'登录工作空间',exact:true}).click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();
 const root='projects/'+fixture.projectId+'/versions/'+fixture.versionId+'/writing',url='/projects/'+fixture.projectId+'/versions/'+fixture.versionId;
 await page.goto(origin+url+'/writing');await expect(page.getByRole('button',{name:'交给小瑜编写',exact:true})).toBeVisible();assert(!(await json(root)).workflow);assert.equal(services.calls.length,0);cases.push('W34-02-reading-does-not-start');
 await page.getByRole('button',{name:'交给小瑜编写',exact:true}).click();await expect(page.getByRole('button',{name:'收起小瑜'})).toBeVisible();await expect(page.locator('.tender-live').first()).toContainText('已收到正文');
 await page.locator('.cloud-header').getByRole('link',{name:'标书项目',exact:true}).click();await expect(page.locator('.cloud-project-card').filter({hasText:'合成标书项目'}).last()).toContainText('正在处理');releaseModel();await expect.poll(async()=>(await json(root)).execution?.state,{timeout:45000}).toBe('succeeded');assert.equal(services.calls.length,5);assert(!(await redis.smembers('jadera:cloud:tender-wake')).includes(staleWake));cases.push('W34-09/11/28-background-and-real-stream-counters');cases.push('W34-26-corrupt-wake-record-does-not-block-valid-goal');
 await page.goto(origin+url+'/writing');await expect(page.locator('.writing-paper')).toContainText('逐项核对');await page.getByRole('button',{name:'AI 候选',exact:true}).click();await expect(page.locator('.writing-context')).toContainText('AI 候选 · 核验');await page.getByRole('button',{name:'关闭正文辅助',exact:true}).click();cases.push('W34-30-candidate-and-evidence');
 await page.getByRole('button',{name:'编辑',exact:true}).click();const editor=page.getByRole('textbox',{name:/段落 /}).first();await editor.fill('人工修订：先核对材料和需求，再开展逐项调试并形成实施记录。');await page.getByRole('button',{name:'保存私有草稿',exact:true}).click();await page.reload();await expect(page.locator('.writing-paper')).toContainText('人工修订');await expect(page.getByRole('button',{name:'继续编辑',exact:true})).toBeVisible();await page.getByRole('button',{name:'继续编辑',exact:true}).click();await editor.fill('人工修订：核对材料、需求清单及实施计划，开展逐项调试，记录验证结果并形成完整交付记录。');await page.getByRole('button',{name:'保存新修订',exact:true}).click();await expect.poll(async()=>(await json(root)).chapters[0].origin).toBe('user');cases.push('W34-14/15-private-draft-reload-and-user-revision');
 await page.getByRole('button',{name:'按当前修订继续核验',exact:true}).click();await expect.poll(async()=>(await json(root)).execution.state,{timeout:45000}).toBe('succeeded');const current=await json(root);assert.equal(current.chapters[0].is_user_locked,true);assert.equal(current.chapters[0].origin,'user');await expect.poll(async()=>(await json(root)).reviews.length,{timeout:45000}).toBe(5);assert.equal(services.calls.length,7);assert.equal((await json(root+'/handoff')).ready,true);await page.getByRole('button',{name:'历史修订',exact:true}).click();await expect(page.locator('.writing-context')).toContainText('人工修订');cases.push('W34-17/31-exact-user-review-and-handoff');
 for(const width of [614,1046,1655])for(const stage of ['writing','review'])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:881});await page.goto(origin+url+'/'+stage);await expect(page.locator('.writing-workspace')).toBeVisible();await expect(page.locator('.writing-paper')).toContainText('人工修订');await page.evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',t==='dark');},theme);
  if(width<=860&&await page.getByRole('button',{name:'收起小瑜'}).isVisible())await page.getByRole('button',{name:'收起小瑜'}).click();
  const layout=await page.evaluate(()=>({width:innerWidth,body:document.documentElement.scrollWidth,headers:[...document.querySelectorAll('.cloud-header,.cloud-assistant>header,.tender-context')].map(e=>e.getBoundingClientRect().height),underlines:[...document.querySelectorAll('a')].filter(e=>getComputedStyle(e).textDecorationLine.includes('underline')).length}));assert(layout.body<=layout.width,JSON.stringify(layout));assert(layout.headers.every(h=>h===48));assert.equal(layout.underlines,0);
  await page.keyboard.press('Tab');if(theme==='dark')await page.screenshot({path:path.join(evidence,stage+'-'+width+'.png')});cases.push('W34-29-layout-'+width+'-'+stage+'-'+theme);
 }
 // B66: checkpoints persist only the private draft, allow in-flight typing and recover exact commands.
 await page.setViewportSize({width:1655,height:881});await page.goto(origin+url+'/writing');await page.getByRole('button',{name:'编辑',exact:true}).click();
 const checkpointPublic=(await json(root)).chapters[0].current_revision_id,checkpointMarker='人工修订：自动私有稿检查点，重新打开后保留完整输入。';
 await editor.fill(checkpointMarker);await expect(page.locator('.writing-checkpoint')).toContainText('检查点已确认',{timeout:12000});
 let checkpointView=await json(root);assert.equal(checkpointView.chapters[0].current_revision_id,checkpointPublic);assert.equal(checkpointView.chapters[0].draft.content.blocks[0].text,checkpointMarker);
 await page.reload();await expect(page.locator('.writing-paper')).toContainText(checkpointMarker);await page.getByRole('button',{name:'继续编辑',exact:true}).click();
 let checkpointSent!:()=>void,releaseCheckpoint!:()=>void;const sentCheckpoint=new Promise<void>(r=>{checkpointSent=r;}),checkpointGate=new Promise<void>(r=>{releaseCheckpoint=r;});let holdCheckpoint=true;
 await page.route('**/writing/draft',async route=>{if(holdCheckpoint){holdCheckpoint=false;checkpointSent();await checkpointGate;}await route.continue();});
 await editor.fill('人工修订：检查点一正在保存');await sentCheckpoint;await expect(editor).toBeEnabled();await editor.fill('人工修订：检查点保存期间继续输入的第二稿，不允许旧回执覆盖。');releaseCheckpoint();
 await expect.poll(async()=>(await json(root)).chapters[0].draft.content.blocks[0].text,{timeout:15000}).toContain('第二稿');await expect(page.locator('.writing-checkpoint')).toContainText('检查点已确认');await page.unroute('**/writing/draft');
 const checkpointBefore=(await json(root)).chapters[0].draft.rev,checkpointCommands:unknown[]=[];let loseCheckpoint=true;
 await page.route('**/writing/draft',async route=>{checkpointCommands.push(route.request().postDataJSON());if(loseCheckpoint){loseCheckpoint=false;await route.fetch();await route.fulfill({status:503,json:{error:{message:'合成私有稿回执丢失'}}});}else await route.continue();});
 await editor.fill('人工修订：自动私有稿已提交但回执丢失，只核对原命令。');await expect(page.locator('.writing-checkpoint')).toContainText('尚未确认',{timeout:12000});await expect(editor).toBeDisabled();
 await page.getByRole('button',{name:'核对并重试保存',exact:true}).click();await expect(page.locator('.writing-checkpoint')).toContainText('检查点已确认');
 assert.equal(checkpointCommands.length,2);assert.deepEqual(checkpointCommands[0],checkpointCommands[1]);checkpointView=await json(root);assert.equal(BigInt(checkpointView.chapters[0].draft.rev),BigInt(checkpointBefore)+1n);assert.equal(checkpointView.chapters[0].current_revision_id,checkpointPublic);await page.unroute('**/writing/draft');
 await page.screenshot({path:path.join(evidence,'private-checkpoint-confirmed.png'),fullPage:true});await page.getByRole('button',{name:'保存新修订',exact:true}).click();await expect(page.locator('.writing-paper')).toContainText('只核对原命令');
 cases.push('B66-private-checkpoint-reopens-without-publishing-and-never-overwrites-newer-in-flight-input');cases.push('B66-private-checkpoint-lost-receipt-replays-one-command-and-one-draft-revision');
 // Two actual pages of the same user must keep the editor's original CAS base.
 await page.setViewportSize({width:1655,height:881});await page.goto(origin+url+'/writing');await page.getByRole('button',{name:'编辑',exact:true}).click();
 const longDraft='窗口一的长人工稿：'+('核对材料、实施步骤、风险和验收记录。'.repeat(160));await editor.fill(longDraft);
 const second=await context.newPage();await second.goto(origin+url+'/writing');await second.getByRole('button',{name:'编辑',exact:true}).click();await second.getByRole('textbox',{name:/段落 /}).first().fill('窗口二已保存的新修订，必须先核对再覆盖。');await second.getByRole('button',{name:'保存新修订',exact:true}).click();
 await expect(page.getByRole('region',{name:'修订冲突'})).toBeVisible({timeout:10000});await expect(editor).toHaveValue(longDraft);await expect(page.getByRole('button',{name:'保存新修订',exact:true})).toBeDisabled();
 await page.getByText('查看当前已保存正文',{exact:true}).click();await expect(page.getByRole('region',{name:'修订冲突'})).toContainText('窗口二已保存的新修订');await page.screenshot({path:path.join(evidence,'concurrent-draft-conflict.png'),fullPage:true});
 await page.getByRole('button',{name:'以新修订为基础继续编辑',exact:true}).click();await expect(editor).toHaveValue(longDraft);await page.getByRole('button',{name:'保存新修订',exact:true}).click();await expect(page.locator('.writing-paper')).toContainText('窗口一的长人工稿');await second.close();cases.push('U4-long-draft-preserves-original-base-and-explicitly-resolves-concurrent-revision');
 await page.getByRole('button',{name:'编辑',exact:true}).click();await editor.fill('人工修订：保存已提交但回执丢失，核对时必须复用同一幂等命令。');
 const saveCommands:unknown[]=[];let loseReceipt=true;await page.route('**/writing/save',async route=>{saveCommands.push(route.request().postDataJSON());if(loseReceipt){loseReceipt=false;await route.fetch();await route.fulfill({status:503,json:{error:{message:'合成回执连接中断'}}});}else await route.continue();});
 const revisionsBefore=Number((await env.admin.query('SELECT count(*)::int n FROM proposal.chapter_revisions WHERE project_id=$1',[fixture.projectId])).rows[0].n);
 await page.getByRole('button',{name:'保存新修订',exact:true}).click();await expect(page.getByRole('button',{name:'核对并重试保存',exact:true})).toBeVisible();await expect(editor).toBeDisabled();await page.screenshot({path:path.join(evidence,'save-receipt-unknown.png'),fullPage:true});
 await page.getByRole('button',{name:'核对并重试保存',exact:true}).click();await expect(page.locator('.writing-paper')).toContainText('保存已提交但回执丢失');assert.equal(saveCommands.length,2);assert.deepEqual(saveCommands[0],saveCommands[1]);assert.equal(Number((await env.admin.query('SELECT count(*)::int n FROM proposal.chapter_revisions WHERE project_id=$1',[fixture.projectId])).rows[0].n),revisionsBefore+1);await page.unroute('**/writing/save');cases.push('U4-lost-save-response-locks-editing-and-replays-the-same-command-once');
 // A second authenticated user must never receive the first user's private draft.
 await page.getByRole('button',{name:'编辑',exact:true}).click();await editor.fill('用户甲长期私有稿：仅自己可见，交接后仍应保留。');await page.getByRole('button',{name:'保存私有草稿',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'私有草稿已保存。'})).toBeVisible();
 auth.flags.loginSubject='usr_other';const otherContext=await browser.newContext({viewport:{width:1655,height:881}}),otherPage=await otherContext.newPage();otherPage.on('pageerror',e=>errors.push(e.message));
 try{
  await otherPage.goto(origin+'/projects');await otherPage.getByRole('link',{name:'登录工作空间',exact:true}).click();auth.flags.loginSubject='usr_fixture';await otherPage.goto(origin+url+'/writing');
  await expect(otherPage.getByRole('button',{name:'编辑',exact:true})).toBeDisabled();await expect(otherPage.locator('.cloud-message')).toContainText('其他协作者已开启人工保护');assert(!(await otherPage.locator('body').innerText()).includes('用户甲长期私有稿'));
  const otherState=await (await otherContext.request.get(origin+'/api/jadera/'+root)).json();assert(otherState.chapters.every((c:{draft?:unknown})=>!c.draft));cases.push('U4-two-users-have-separate-private-drafts-and-cannot-steal-active-protection');
  await expect(page.getByRole('button',{name:'释放人工保护',exact:true})).toBeEnabled();await page.getByRole('button',{name:'释放人工保护',exact:true}).click();await otherPage.reload();await otherPage.getByRole('button',{name:'编辑',exact:true}).click();await otherPage.getByRole('textbox',{name:/段落 /}).first().fill('用户乙已保存的协作正文：明确接手并完成核对。');await otherPage.getByRole('button',{name:'保存新修订',exact:true}).click();await expect(otherPage.locator('.writing-paper')).toContainText('用户乙已保存');
  await page.reload();await expect(page.locator('.writing-paper')).toContainText('用户乙已保存');await expect(page.getByRole('region',{name:'旧私有草稿'})).toBeVisible();await expect(page.getByRole('button',{name:'核对后恢复私有稿',exact:true})).toBeDisabled();await page.screenshot({path:path.join(evidence,'collaborator-protected-old-draft.png'),fullPage:true});
  await otherPage.getByRole('button',{name:'释放人工保护',exact:true}).click();await page.reload();await page.getByRole('button',{name:'核对后恢复私有稿',exact:true}).click();await expect(page.getByRole('region',{name:'修订冲突'})).toBeVisible();await page.getByRole('region',{name:'修订冲突'}).getByText('查看当前已保存正文',{exact:true}).click();await expect(page.getByRole('region',{name:'修订冲突'})).toContainText('用户乙已保存的协作正文');await expect(editor).toHaveValue('用户甲长期私有稿：仅自己可见，交接后仍应保留。');await expect(page.getByRole('button',{name:'保存私有草稿',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'以新修订为基础继续编辑',exact:true}).click();await page.getByRole('button',{name:'保存私有草稿',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'私有草稿已保存。'})).toBeVisible();const restored=await json(root);assert.equal(restored.chapters[0].draftStale,false);assert(restored.chapters[0].content.blocks[0].text.includes('用户乙已保存'));assert(restored.chapters[0].draft.content.blocks[0].text.includes('用户甲长期私有稿'));await page.screenshot({path:path.join(evidence,'private-draft-restored-after-handover.png'),fullPage:true});cases.push('U4-stale-private-draft-never-masquerades-as-public-content-and-explicitly-rebases-after-handover');
 }finally{auth.flags.loginSubject='usr_fixture';await otherContext.close();}
 await page.goto(origin+url+'/planning');await expect(page.locator('.tender-progress').first()).toContainText('已完成');if(!await page.getByRole('button',{name:'收起小瑜',exact:true}).isVisible())await page.getByRole('button',{name:'小瑜',exact:true}).click();await page.locator('.cloud-header').getByRole('link',{name:'标书项目',exact:true}).click();await expect(page.locator('.tender-assistant')).toContainText('自动完成读取');cases.push('W34-28-assistant-follows-last-active-workflow');
 assert.equal(errors.length,0,errors.join('\n'));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({status:'passed',cases,modelCalls:services.calls.length,paidCalls:0,normalOidc:true,actualNext:true,postgres:true,errors},null,2)+'\n');console.log(JSON.stringify({status:'passed',cases:cases.length,modelCalls:services.calls.length}));
}catch(e){await json('projects/'+fixture.projectId+'/versions/'+fixture.versionId+'/writing').then(v=>fs.writeFileSync(path.join(evidence,'failure-state.json'),JSON.stringify(v))).catch(()=>{});await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw e;}
finally{releaseModel();await browser.close();if(child.exitCode===null){child.kill();await once(child,'exit').catch(()=>{});}logs.end();capabilities.closeAllConnections();await new Promise<void>(r=>capabilities.close(()=>r()));await redis.quit();await resp?.close();await auth.close();await env.close();}
