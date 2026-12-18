import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {chromium,expect,type BrowserContext,type Page} from '@playwright/test';
import Redis from 'ioredis';
import {localResp} from './resp';
import {oidcFixture} from './oidc.mjs';
import {createVault} from '../server/vault';

import {mapping} from '../../../agent-server/test-support/r4-migration-fixture.mjs';
import {canonicalFixture} from '../../../agent-server/test-support/r41-fixture.mjs';
import {scope} from '../../../agent-server/test-support/database-fixtures.mjs';
import {environment} from '../../../agent-server/test-support/r21-fixtures.mjs';
import {startOssFixture} from '../../../agent-server/test-support/oss-fixture.mjs';
import {createFileService} from '../../../agent-server/dist/files/service.js';
import {canonicalPlan,materializeCanonical} from '../../../agent-server/scripts/migration/canonical.mjs';
import {planMigration} from '../../../agent-server/scripts/migration/manifest.mjs';
import {preserveMigration} from '../../../agent-server/scripts/migration/preserve.mjs';
const protocolClient=process.env.JADERA_TEST_PROTOCOL_CLIENT??'jadera';
const readOnly=process.env.JADERA_TEST_RELEASE_READ_ONLY==='true';
const evidence=path.resolve(process.env.JADERA_TEST_EVIDENCE??'../../out/r41-closure/browser');fs.mkdirSync(evidence,{recursive:true});
const env=await environment(),f=await env.fixture({binding:mapping.scope}),oss=await startOssFixture(),fixture={...f,oss};
const files=createFileService(f.persistence,oss.store),operator=await scope(mapping.scope,{actor:{kind:'service',id:'migration_operator'},mode:'service',allowedActions:['migration.write','project.read','file.write','file.read'],expiresAtMs:Date.now()+600000}),value=canonicalFixture(),sourcePlan=planMigration(value,[mapping]),plan=canonicalPlan(value,sourcePlan,{actors:['usr_fixture']});
const preserved=await preserveMigration({boundary:undefined,value,plan:sourcePlan,expectedPlanHash:sourcePlan.planHash,scope:operator,files});await materializeCanonical({boundary:undefined,value,sourcePlan,plan,expectedPlanHash:plan.planHash,scope:operator,persistence:f.persistence,files,archiveFileId:preserved.preserved[0].id});
const auth=await oidcFixture(fixture.binding,{clientId:protocolClient}),resp=process.env.R31_REDIS_URL?null:await localResp();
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
const childEnv={...process.env};
if(readOnly)for(const key of ['JADERA_CLOUD_ATLAS_ORIGIN','JADERA_CLOUD_RUNOS_ORIGIN','JADERA_CLOUD_AI_ENDPOINT','JADERA_CLOUD_AI_POLICY_REVISION','JADERA_CLOUD_AI_COST_POLICY'])delete childEnv[key];
const child=spawn(process.execPath,process.platform==='win32'?['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)]:[standalone],{
 cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...childEnv,PORT:String(port),HOSTNAME:'127.0.0.1',
 JADERA_CLOUD_ORIGIN:origin,JADERA_CLOUD_ISSUER:auth.origin,JADERA_CLOUD_PLATFORM_ORIGIN:auth.origin,
 JADERA_CLOUD_CLIENT_SECRET:auth.secret,JADERA_CLOUD_CLIENT_ID:protocolClient,JADERA_CLOUD_PRODUCT_ID:fixture.binding.productId,
 JADERA_CLOUD_REDIS_URL:redisUrl,JADERA_CLOUD_SESSION_KEY:sessionKey.toString('hex'),JADERA_CLOUD_DATABASE_URL:fixture.serviceUrl,JADERA_CLOUD_RELEASE_MODE:readOnly?'read-only':'active',
 JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({region:'oss-cn-beijing',bucket:'r13-test-only',prefix:'r13-acceptance/fixture/',fixtureOrigin:fixture.oss.origin,credentials:{accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential'}})}});
child.stdout.pipe(logs);child.stderr.pipe(logs);
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{})});
const context=await browser.newContext({viewport:{width:1655,height:881}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
const vault=createVault(redis,sessionKey,'jadera:cloud:');
const json=async(resource:string,method='GET',body?:unknown,ctx=context,extra:Record<string,string>={})=>{
 const response=await ctx.request.fetch(origin+'/api/jadera/'+resource,{method,headers:{origin,...extra},...(body===undefined?{}:{data:body})});return {status:response.status(),body:await response.json()};
};
async function login(ctx:BrowserContext=context,target:Page=page){await target.goto(origin+'/projects');await target.getByRole('link',{name:'登录工作空间',exact:true}).click();await expect(target.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();}
async function rotate(){const sid=(await context.cookies()).find(c=>c.name==='jadera_cloud_session')!.value;const saved=await vault.read<Record<string,unknown>>('session',sid);await vault.put('session',sid,{...saved,expires:Date.now()+15000},3600);}
async function screenshot(name:string){await page.screenshot({path:path.join(evidence,name+'.png'),fullPage:true,animations:'disabled'});}
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 await login();await page.getByRole('link',{name:'查看历史',exact:true}).click();await expect(page.getByRole('heading',{name:'历史项目与资料',exact:true})).toBeVisible();await expect(page.locator('.migration-row')).toHaveCount(1);await page.getByRole('button',{name:'小瑜',exact:true}).click();await expect(page.locator('.cloud-assistant')).toContainText('核对旧内容，接续当前项目');await expect(page.locator('.cloud-assistant')).not.toContainText('正在处理');await page.getByRole('button',{name:'收起小瑜',exact:true}).click();cases.push('M41-normal-login-history-discovery-and-contextual-assistant');
 await page.locator('.migration-row').click();await expect(page.getByRole('region',{name:'历史记录详情'})).toContainText('项目信息与主文件已接续');await page.getByRole('link',{name:'查看版本内容与原件'}).click();await expect(page.locator('.migration-row')).toHaveCount(8);assert(!(await page.locator('body').innerText()).includes('DO_NOT_EXPOSE'));cases.push('M41-bounded-history-excludes-private-and-internal-runtime');
 await page.getByLabel('历史记录类型').selectOption('document');await expect(page.locator('.migration-row')).toHaveCount(5);await page.getByLabel('检索历史资料').fill('bid_chapter');await page.getByRole('button',{name:'查找',exact:true}).click();await expect(page.locator('.migration-row')).toHaveCount(1);await page.locator('.migration-row').click();await expect(page.locator('.migration-record-reader')).toContainText('历史人工正文');
 for(const width of [363,760,1046,1655]){await page.setViewportSize({width,height:881});await expect(page.locator('.migration-record-reader')).toBeVisible();assert((await page.getByLabel('检索历史资料').boundingBox())!.width>=180);const g=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,header:document.querySelector('.cloud-header')?.getBoundingClientRect().height,underlines:[...document.querySelectorAll('a')].filter(e=>getComputedStyle(e).textDecorationLine.includes('underline')).length}));assert(g.scroll<=g.width,JSON.stringify(g));assert.equal(g.header,48);assert.equal(g.underlines,0);await screenshot('history-body-'+width);}cases.push('M41-readonly-business-body-four-responsive-widths');
 await page.setViewportSize({width:1655,height:881});await page.goto(origin+'/projects/history?container=projects/prj_abcd&category=file');await expect(page.locator('.migration-row')).toHaveCount(1);await page.locator('.migration-row').click();const download=page.getByRole('link',{name:'下载原件',exact:true}),downloadUrl=await download.getAttribute('href');assert(downloadUrl);const original=await context.request.get(origin+downloadUrl);assert.equal(original.status(),200);assert.equal(createHash('sha256').update(await original.body()).digest('hex'),value.objects[0].sha256);const m=downloadUrl.match(/files\/([^?]+).*historyItemId=([^&]+)/)!;assert.equal((await json('files/'+m[1]+'/register?historyItemId='+m[2],'POST',{})).status,readOnly?503:409);
 await page.getByRole('link',{name:'浏览原件',exact:true}).click();await expect(page.getByRole('region',{name:'文件工作台'})).toBeVisible();await expect(page.getByLabel('阅读内容')).toContainText('合成历史原件');await expect(page.getByRole('button',{name:'保存新修订'})).toHaveCount(0);await screenshot('history-original-1655');cases.push('M41-original-existing-reader-download-hash-readonly');
 await page.goto(origin+'/projects/'+plan.projects[0].id);await expect(page.getByRole('heading',{name:'合成历史标书',exact:true})).toBeVisible();await expect(page.locator('.cloud-version')).toHaveCount(1);await page.getByRole('link',{name:'历史项目与资料',exact:true}).click();await expect(page.locator('.migration-row')).toHaveCount(8);cases.push('M41-canonical-overview-version-basis-and-contextual-history');
 const invalidProjectRequests:string[]=[];
 const observeLegacyRequest=(request:{url:()=>string})=>{if(request.url().includes('/api/jadera/projects/prj_'))invalidProjectRequests.push(request.url());};
 page.on('request',observeLegacyRequest);
 await page.goto(origin+'/projects/prj_abcd/versions/prj_abcd/chapters');
 await expect(page).toHaveURL(origin+'/projects/'+plan.projects[0].id+'/versions/'+plan.projects[0].versionId+'/writing');
 await expect(page.getByRole('navigation',{name:'编制流程'}).locator('[aria-current="step"]')).toContainText('正文编写');
 await expect(page.getByRole('heading',{name:'建立第一份标书',exact:true})).toHaveCount(0);
 assert.deepEqual(invalidProjectRequests,[]);
 page.off('request',observeLegacyRequest);
 await page.goto(origin+'/projects/prj_missing/versions/prj_missing/chapters');
 await expect(page).toHaveURL(origin+'/projects/history?container=projects%2Fprj_missing');
 await expect(page.getByRole('heading',{name:'没有匹配的历史记录',exact:true})).toBeVisible();
 const legacyLookup=origin+'/api/jadera/history?container=projects%2Fprj_abcd&category=project&limit=2';
 await page.route(legacyLookup,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'历史资料暂时无法读取。'}})}),{times:1});
 await page.goto(origin+'/projects/prj_abcd');
 await expect(page.locator('main').getByRole('alert')).toContainText('历史资料暂时无法读取');
 await expect(page.getByRole('heading',{name:'建立第一份标书',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'重新读取',exact:true}).click();
 await expect(page).toHaveURL(origin+'/projects/'+plan.projects[0].id);
 await expect(page.getByRole('heading',{name:'合成历史标书',exact:true})).toBeVisible();
 await page.goto(origin+'/projects/'+randomUUID());
 await expect(page.locator('main').getByRole('alert')).toBeVisible();
 await expect(page.getByRole('heading',{name:'建立第一份标书',exact:true})).toHaveCount(0);
 await expect(page.locator('main').getByRole('status')).toContainText('项目暂时无法读取');
 cases.push('M41-old-project-links-use-scoped-migration-mapping-and-retain-unmapped-history');
 const all=(await json('history?limit=100')).body;assert.equal(all.length,8);for(const row of all){assert(!JSON.stringify(row).includes('DO_NOT_EXPOSE'));}assert.equal((await json('history','POST',{})).status,readOnly?503:404);assert.equal((await json('history?limit=101')).status,400);auth.flags.valid=false;assert.equal((await json('history')).status,403);auth.flags.valid=true;cases.push('M41-no-http-import-invalid-pagination-and-auth-boundary');
 if(readOnly){
  const bootstrap=await json('bootstrap');assert.equal(bootstrap.status,200);assert.equal(bootstrap.body.canWrite,false);assert.equal(bootstrap.body.canApprove,false);
  for(const [resource,method] of [['projects','POST'],['setup-draft','PUT'],['projects','PATCH'],['document-events/fixture','POST']]){
   const blocked=await json(resource,method,{});assert.equal(blocked.status,503);assert.equal(blocked.body.error.code,'BUSINESS_READ_ONLY');
  }
  const delivery=await context.request.post(origin+'/api/webhooks/vxture',{data:{}});assert.equal(delivery.status(),503);assert.equal(delivery.headers()['retry-after'],'60');
  assert.equal((await json('projects')).body.length,1);
  const project=plan.projects[0],versionPath='projects/'+project.id+'/versions/'+project.versionId;
  const tender=await json(versionPath+'/workflow');
  assert.equal(tender.status,200);
  assert.equal(tender.body.version.id,project.versionId);
  assert.equal(tender.body.sources.length,1);
  assert.equal(tender.body.execution,null);
  await page.goto(origin+'/'+versionPath+'/analysis');
  await expect(page.getByRole('heading',{name:'从可信依据，到可编写的规划'})).toBeVisible();
  cases.push('C42-authenticated-workflow-query-without-ai-endpoints-or-cost-policy');
  cases.push('C42-authenticated-release-reads-with-project-office-and-provisioning-writes-fenced');
 }
 if(process.env.JADERA_TEST_FINAL_IDENTITY==='true'){
  const sessionId=(await context.cookies()).find(c=>c.name==='jadera_cloud_session')!.value;
  const session=await vault.read<Record<string,unknown>>('session',sessionId);
  assert(session);
  await vault.put('session',sessionId,{...session,authorityChecked:Date.now()-31000},3600);
  const attempts=auth.counts.refreshAttempts;
  auth.flags.refreshStatus=400;
  try{
   assert.equal((await json('bootstrap')).status,200);
   auth.flags.valid=false;
   assert.equal((await json('bootstrap')).status,403);
   assert.equal(auth.counts.refreshAttempts,attempts);
  }finally{auth.flags.valid=true;auth.flags.refreshStatus=200;}
  cases.push('C42-valid-access-token-survives-an-unavailable-refresh-and-still-honors-revocation');
 }
 if(process.env.JADERA_TEST_FINAL_IDENTITY==='true'){await rotate();assert.equal((await json('bootstrap')).status,200);assert(auth.counts.refresh>0);auth.flags.productCode='unrelated-product';assert.equal((await json('bootstrap')).status,403);auth.flags.productCode='jadera';assert.equal((await json('bootstrap')).status,200);cases.push('C42-final-jadera-client-login-refresh-and-commercial-ticket-binding');}
 if(process.env.JADERA_TEST_FINAL_IDENTITY==='true'){
  await rotate();let reached!:()=>void,release!:()=>void;const started=new Promise<void>(r=>reached=r),hold=new Promise<void>(r=>release=r);auth.flags.refreshHold={started:reached,release:hold};const refreshBefore=auth.counts.refresh,first=json('bootstrap');await started;
  const second=json('bootstrap');let early:{status:number;body:unknown}|null=null;
  try{early=await Promise.race([second,new Promise<null>(r=>setTimeout(()=>r(null),500))]);}finally{release();}
  const results=await Promise.all([first,second]);assert.equal(early,null,'A concurrent request must await the owned refresh, not return a lock error');assert(results.every(r=>r.status===200),JSON.stringify(results));assert.equal(auth.counts.refresh,refreshBefore+1);cases.push('C42-concurrent-real-http-requests-share-one-held-refresh');
 }
 if(process.env.JADERA_TEST_FINAL_IDENTITY==='true'){
  const event='http://schemas.openid.net/event/backchannel-logout'; // NOSONAR S5332: independent standard claim key; no network request is made to this namespace.
  const seconds=Math.floor(Date.now()/1000),base={jti:'logout-fixture',iat:seconds,exp:seconds+120,events:{[event]:{}}};
  const post=(token:string)=>context.request.post(origin+'/auth/backchannel-logout',{form:{logout_token:token}});
  for(const claims of [{events:{}},{nonce:'forbidden'},{sid:''},{iat:seconds+120},{exp:seconds-1},{iss:'https://wrong.invalid'},{jti:''}])assert.equal((await post(auth.jwt({...base,...claims}))).status(),401);
  assert.equal((await post(auth.jwt(base,'unrelated-client'))).status(),401);assert.equal((await post(auth.jwt({}))).status(),401);
  const signed=auth.jwt(base),parts=signed.split('.');parts[2]=(parts[2]![0]==='a'?'b':'a')+parts[2]!.slice(1);assert.equal((await post(parts.join('.'))).status(),401);
  assert.equal((await context.request.post(origin+'/auth/backchannel-logout',{data:{logout_token:signed}})).status(),400);assert.equal((await context.request.post(origin+'/auth/not-logout',{headers:{origin}})).status(),400);assert.equal((await json('bootstrap')).status,200);cases.push('C42-logout-rejects-forgery-wrong-aud-event-nonce-time-and-route');
  const sibling=await browser.newContext(),other=await browser.newContext(),originalSid=auth.flags.loginSid;let release=()=>{};
  try{
   await login(sibling,await sibling.newPage());auth.flags.loginSid=randomUUID();await login(other,await other.newPage());auth.flags.loginSid=originalSid;
   await rotate();let reached!:()=>void;const started=new Promise<void>(r=>reached=r),hold=new Promise<void>(r=>release=r);auth.flags.refreshHold={started:reached,release:hold};const pending=json('bootstrap');await started;const waiting=json('bootstrap');
   try{assert.equal((await post(signed)).status(),200);assert.equal((await post(signed)).status(),200);}finally{release();}
   assert.equal((await pending).status,401);assert.equal((await waiting).status,401);assert.equal((await json('bootstrap')).status,401);assert.equal((await json('bootstrap','GET',undefined,sibling)).status,401);assert.equal((await json('bootstrap','GET',undefined,other)).status,200);cases.push('C42-platform-logout-real-http-held-refresh-sibling-replay-other-device');
  }finally{release();auth.flags.loginSid=originalSid;await sibling.close();await other.close();}
 }
 assert.equal(errors.length,0,errors.join('\n'));fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({passed:true,cases,screens:5,realAiCalls:0,errors},null,2));console.log(JSON.stringify({passed:true,cases:cases.length,screens:5}));
}catch(e){await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});console.error(JSON.stringify({url:page.url(),alerts:await page.getByRole('alert').allTextContents()}));throw e;}
finally{await context.close();await browser.close();if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}logs.end();await redis.quit();await resp?.close();await auth.close();await oss.close();await env.close();}
