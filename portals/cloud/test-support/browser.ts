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
import {createVault} from '../server/vault';

const evidence=path.resolve(process.env.JADERA_TEST_R31_EVIDENCE??'../../out/r31-evidence');fs.mkdirSync(evidence,{recursive:true});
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
async function rotate(){const sid=(await context.cookies()).find(c=>c.name==='jadera_cloud_session')!.value;const saved=await vault.read<Record<string,unknown>>('session',sid);await vault.put('session',sid,{...saved,expires:Date.now()+15000},3600);}
async function screenshot(name:string){await page.locator('.cloud-main').evaluate((main:HTMLElement)=>main.scrollTo({top:0}));await page.screenshot({path:path.join(evidence,name+'.png'),fullPage:true,animations:'disabled'});}
try{
 await expect.poll(async()=>{try{return (await fetch(origin+'/projects')).status;}catch{return 0;}},{timeout:60000}).toBe(200);
 assert.equal((await json('projects')).status,401);
 let callback='';page.on('request',r=>{if(r.url().includes('/auth/callback?'))callback=r.url();});
 await login();assert(callback);assert.equal((await context.request.get(callback)).status(),401);
 const cookie=(await context.cookies()).find(c=>c.name==='jadera_cloud_session');assert(cookie?.httpOnly);assert.equal(cookie.sameSite,'Lax');assert(!cookie.value.includes('.'));
 const boot=await json('bootstrap');assert.equal(boot.status,200);assert(!JSON.stringify(boot).includes('accessToken'));assert.equal(boot.body.members[0].id,'usr_fixture');
 assert.equal((await json('setup-draft','PUT',{},context,{origin:'https://untrusted.invalid'})).status,403);
 auth.flags.sessionStatus=503;assert.equal((await json('projects')).status,503);assert((await context.cookies()).some(c=>c.name==='jadera_cloud_session'));auth.flags.sessionStatus=200;
 auth.flags.valid=false;assert.equal((await json('projects')).status,403);auth.flags.valid=true;
 auth.flags.entitled=false;assert.equal((await json('projects')).status,403);auth.flags.entitled=true;
 auth.flags.entitlementStatus='expiring';auth.flags.currentPeriodEnd=new Date(Date.now()+60000).toISOString();
 await page.reload();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();
 assert.equal((await json('bootstrap')).status,200);assert.equal((await json('projects')).status,200);
 auth.flags.currentPeriodEnd=new Date(Date.now()-1000).toISOString();assert.equal((await json('projects')).status,403);
 auth.flags.currentPeriodEnd=null;assert.equal((await json('bootstrap')).status,403);
 auth.flags.entitlementStatus='active';assert.equal((await json('projects')).status,200);
 auth.flags.roles=[];await rotate();assert.equal((await json('projects')).status,403);auth.flags.roles=['workspace:owner'];await rotate();assert.equal((await json('projects')).status,200);
 const invalid=await browser.newContext();const invalidPage=await invalid.newPage();auth.flags.nonceWrong=true;await invalidPage.goto(origin+'/auth/login');await expect(invalidPage.locator('body')).toContainText('SCOPE_INVALID');auth.flags.nonceWrong=false;assert(!(await invalid.cookies()).some(c=>c.name==='jadera_cloud_session'));await invalid.close();cases.push('J31-23');

 await page.getByRole('button',{name:'新建标书',exact:true}).click();await expect(page.getByRole('heading',{name:'创建标书',exact:true})).toBeVisible();assert(page.url().includes('/new/project'));
 await page.getByLabel('项目名称',{exact:true}).fill('R3.1 合成采购项目');await page.getByLabel('项目编号',{exact:true}).fill('R31-'+randomUUID().slice(0,8));
 // Fail one transport save, then continue through the real API and database.
 await page.route('**/api/jadera/setup-draft',route=>route.request().method()==='PUT'?route.fulfill({status:503,json:{error:{code:'PERSISTENCE_FAILED',message:'合成保存故障，请重试。'}}}):route.continue());
 await page.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(page.getByRole('main').getByRole('alert')).toContainText('合成保存故障');await expect(page.getByLabel('项目名称',{exact:true})).toHaveValue('R3.1 合成采购项目');assert.equal((await json('projects')).body.length,0);await page.unroute('**/api/jadera/setup-draft');
 const original=Buffer.from('# 合成招标原文\n仅用于本地开发验收。');
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'选择文件',exact:true}).click();await (await chooser).setFiles({name:'验收招标原文.md',mimeType:'text/markdown',buffer:original});await expect(page.getByRole('status')).toContainText('草稿已保存');
 await screenshot('create-project-1655');await page.reload();await expect(page.getByLabel('项目名称',{exact:true})).toHaveValue('R3.1 合成采购项目');
 await page.getByRole('button',{name:'下一步',exact:true}).click();await expect(page.getByLabel('版本名称',{exact:true})).toBeVisible();await page.getByLabel('版本名称',{exact:true}).fill('技术方案');
 await screenshot('version-step2-1655');await page.getByRole('tab',{name:'本版材料'}).click();await expect(page.getByRole('heading',{name:'本版材料',exact:true})).toBeVisible();await screenshot('version-step3-1655');
 await page.getByRole('tab',{name:'成果格式'}).click();await page.getByLabel('文件名称',{exact:true}).fill('技术投标文件');await screenshot('version-step4-1655');
 await page.getByRole('tab',{name:'配置摘要'}).click();await screenshot('version-step5-1655');
 await page.getByRole('button',{name:'创建标书',exact:true}).click();await expect(page.getByRole('heading',{name:'R3.1 合成采购项目',exact:true})).toBeVisible();
 const projectId=new URL(page.url()).pathname.split('/')[2]!;let overview=(await json('projects/'+projectId+'/overview')).body;const v1=overview.versions[0].id;
 assert.equal(overview.versions.length,1);assert.equal(overview.sources.length,1);assert.equal(overview.adopted[v1].length,1);
 const download=await context.request.get(origin+'/api/jadera/files/'+overview.sources[0].file_version_id+'?projectId='+projectId);assert.equal(download.status(),200);assert.equal(createHash('sha256').update(await download.body()).digest('hex'),createHash('sha256').update(original).digest('hex'));assert(!JSON.stringify(download.headers()).includes('private_locator'));
 const counts=(await env.admin.query('SELECT count(*)::int n FROM execution.runs WHERE project_id=$1',[projectId])).rows[0];assert.equal(counts.n,0);cases.push('J31-26');
 await page.getByRole('button',{name:'小瑜',exact:true}).click();await expect(page.getByRole('button',{name:'收起小瑜'})).toBeVisible();
 await page.getByRole('button',{name:'项目设置',exact:true}).click();await expect(page.getByLabel('项目名称',{exact:true})).toHaveValue('R3.1 合成采购项目');await expect(page.getByRole('button',{name:'收起小瑜'})).toBeVisible();await screenshot('edit-project-1655');
 await page.getByLabel('项目名称',{exact:true}).fill('R3.1 验收项目');await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.getByRole('button',{name:'确认保存变更',exact:true}).click();await expect(page.getByRole('heading',{name:'R3.1 验收项目',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'新建版本',exact:true}).click();await expect(page.getByLabel('版本名称',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'上一步',exact:true})).toHaveCount(0);await page.getByLabel('版本名称',{exact:true}).fill('商务方案');await screenshot('create-version-1655');
 await page.getByRole('tab',{name:'配置摘要'}).click();await page.getByRole('button',{name:'创建版本',exact:true}).click();await expect(page.getByRole('button',{name:'编辑版本商务方案',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'编辑版本技术方案',exact:true}).click();await expect(page.getByLabel('版本名称',{exact:true})).toHaveValue('技术方案');await screenshot('edit-version-1655');await page.getByRole('tab',{name:'成果格式'}).click();await page.getByLabel('文件名称',{exact:true}).fill('技术文件修订');await page.getByRole('tab',{name:'配置摘要'}).click();await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.getByRole('button',{name:'确认保存变更',exact:true}).click();await expect(page.getByRole('heading',{name:'R3.1 验收项目',exact:true})).toBeVisible();cases.push('J31-25');
 await page.getByText('管理招标资料',{exact:true}).click();await page.getByLabel('材料用途',{exact:true}).selectOption('clarification');await page.getByLabel('上传原件',{exact:true}).setInputFiles({name:'补遗.md',mimeType:'text/markdown',buffer:Buffer.from('合成补遗')});await expect(page.getByRole('main').getByRole('status')).toContainText('材料已添加');
 overview=(await json('projects/'+projectId+'/overview')).body;assert.equal(overview.adopted[v1].length,1);const added=overview.sources.find((s:{purpose:string})=>s.purpose==='clarification');
 await page.getByText('调整版本采用范围',{exact:true}).click();await page.getByLabel('选择采用版本',{exact:true}).selectOption(v1);await page.getByRole('checkbox',{name:'采用补遗.md',exact:true}).check();await page.getByRole('button',{name:'核对采用影响'}).click();await page.getByRole('button',{name:'确认保存变更'}).click();await expect.poll(async()=>((await json('projects/'+projectId+'/overview')).body.adopted[v1].length)).toBe(2);
 await page.reload();await page.getByText('调整版本采用范围',{exact:true}).click();await expect(page.getByRole('checkbox',{name:'采用补遗.md',exact:true})).toBeChecked();
 for(const width of [1655,1046,614]){
  await page.setViewportSize({width,height:881});await screenshot('overview-'+width);
  const layout=await page.evaluate(()=>({width:innerWidth,body:document.documentElement.scrollWidth,headers:[...document.querySelectorAll('.cloud-header,.cloud-assistant>header')].map(e=>e.getBoundingClientRect().height),underlines:[...document.querySelectorAll('a')].filter(e=>getComputedStyle(e).textDecorationLine.includes('underline')).length}));assert(layout.body<=layout.width);assert(layout.headers.every(h=>h===48));assert.equal(layout.underlines,0);
  if(width===614){await expect(page.locator('.cloud-nav')).toHaveCount(0);await page.getByRole('button',{name:'收起小瑜'}).click();await screenshot('overview-614-content');await page.getByRole('button',{name:'小瑜',exact:true}).click();}
 }
 await page.getByRole('button',{name:'收起小瑜'}).click();await page.setViewportSize({width:1655,height:881});await page.reload();await expect(page.locator('.cloud-nav')).toHaveCount(0);
 await page.goBack();await expect(page.locator('.cloud-nav')).toHaveCount(0);await page.goForward();await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false');await expect(page.locator('.cloud-nav')).toHaveCount(0);
 const focusFirst=async()=>{await page.locator('body').evaluate((body:HTMLElement)=>{body.tabIndex=-1;body.focus();body.removeAttribute('tabindex');});await page.keyboard.press('Tab');};
 await focusFirst();await expect(page.locator('.cloud-brand')).toBeFocused();
 await page.getByRole('navigation',{name:'产品导航'}).getByRole('link',{name:'标书项目',exact:true}).click();await expect(page.getByRole('heading',{name:'标书项目',exact:true})).toBeVisible();await expect(page.locator('.cloud-project-card')).toHaveCount(1);
 await page.getByRole('textbox',{name:'搜索标书项目'}).fill('不匹配的项目名称');await expect(page.getByText('没有匹配的项目',{exact:true})).toBeVisible();await page.getByRole('textbox',{name:'搜索标书项目'}).fill('R3.1 验收');await expect(page.locator('.cloud-project-card')).toHaveCount(1);
 await page.getByLabel('列表视图',{exact:true}).click();await expect(page.locator('.jadera-project-rows.list')).toBeVisible();await screenshot('project-list-1655');await page.getByLabel('卡片视图',{exact:true}).click();await screenshot('project-cards-1655');
 for(const width of [1046,614,363]){await page.setViewportSize({width,height:881});await expect(page.locator('.cloud-nav')).toHaveCount(0);await focusFirst();if(width>860)await expect(page.locator('.cloud-brand')).toBeFocused();else{await expect(page.getByRole('button',{name:'功能板块',exact:true})).toBeFocused();await page.getByRole('button',{name:'功能板块',exact:true}).click();await expect(page.getByRole('menuitem',{name:'历史项目与资料',exact:true})).toBeVisible();await page.keyboard.press('Escape');}assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Restored collection must fit');await screenshot('project-cards-'+width);}
 await page.setViewportSize({width:1655,height:881});cases.push('J31-27');cases.push('Web collection restores top navigation, search, real dates and card/list interaction without a product sidebar');
 // Same RP cookie: refresh/logout crosses an actual held HTTP response.
 await page.waitForLoadState('networkidle');
 await rotate();let reached!:()=>void,release!:()=>void;const started=new Promise<void>(r=>reached=r),hold=new Promise<void>(r=>release=r);auth.flags.refreshHold={started:reached,release:hold};const pending=json('bootstrap');await started;
 assert.equal((await context.request.post(origin+'/auth/logout',{headers:{origin}})).status(),200);release();const afterLogout=await pending;assert.equal(afterLogout.status,401,JSON.stringify(afterLogout.body));assert.equal((await json('projects')).status,401);
 assert.equal(errors.length,0,errors.join('\n'));
 fs.writeFileSync(path.join(evidence,'browser-results.json'),JSON.stringify({schema:'jadera-r31-browser-acceptance/1',status:'passed',cases,viewports:[363,614,1046,1655],normalOidc:true,productionBuild:true,standalone:process.platform!=='win32',collectionUsesTopNavigation:true,narrowLauncherKeyboardReachable:true,originalSha256:createHash('sha256').update(original).digest('hex'),additionalSource:added.source_version_id,consoleErrors:errors,paidCalls:0,productionOperations:0},null,2)+'\n');
 console.log(JSON.stringify({status:'passed',cases,errors}));
}catch(e){await screenshot('failure').catch(()=>{});console.error(JSON.stringify({path:new URL(page.url()).pathname,counts:auth.counts,cookieNames:(await context.cookies()).map(c=>c.name),errors}));throw e;}
finally{await browser.close();if(child.exitCode===null){child.kill();await once(child,'exit').catch(()=>{});}logs.end();await redis.quit();await resp?.close();await auth.close();await env.close();}
