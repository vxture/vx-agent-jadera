/** Run the independent production-shaped artifact without source or live credentials. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {once} from 'node:events';
import {cpSync,mkdtempSync,rmSync} from 'node:fs';import {createServer} from 'node:net';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const cloud=fileURLToPath(new URL('../../portals/cloud/',import.meta.url)),parent=resolve(tmpdir()),artifact=mkdtempSync(join(parent,'jadera-release-'));let child;
try{
 cpSync(join(cloud,'.next/standalone'),artifact,{recursive:true});const runDir=join(artifact,'portals/cloud');
 cpSync(join(cloud,'.next/static'),join(runDir,'.next/static'),{recursive:true});cpSync(join(cloud,'public'),join(runDir,'public'),{recursive:true});
 const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise((r,j)=>socket.close(e=>e?j(e):r()));
 const env=Object.fromEntries(['PATH','SystemRoot','WINDIR','TEMP','TMP','HOME','USERPROFILE'].filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
 child=spawn(process.execPath,[join(runDir,'server.js')],{cwd:artifact,env:{...env,HOSTNAME:'127.0.0.1',PORT:String(port),NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']});let log='';child.stdout.on('data',b=>{log+=String(b);});child.stderr.on('data',b=>{log+=String(b);});
 const request=(p,options={})=>fetch('http://127.0.0.1:'+port+p,{redirect:'manual',signal:AbortSignal.timeout(5000),...options});let started=false;
 for(let i=0;i<100;i++){if(child.exitCode!==null)break;if(await request('/api/health').then(r=>r.ok,()=>false)){started=true;break;}await delay(100);}
 assert(started,'Independent standalone failed: '+log);const health=await(await request('/api/health')).json();assert.equal(health.product,'jadera');assert.equal(health.runtime,'independent-cloud');
 const ready=await request('/api/ready');assert.equal(ready.status,503);assert.equal(ready.headers.get('cache-control'),'no-store');assert.equal((await ready.json()).status,'unavailable');
 const webhook=await request('/api/webhooks/vxture',{method:'POST',body:'{}'});assert.equal(webhook.status,503);assert.equal((await webhook.json()).reason,'PROVISION_CONFIG_UNAVAILABLE');
 assert.equal((await request('/api/game')).status,404);assert.equal((await request('/api/workbench')).status,404);
 console.log('Jadera independent standalone release smoke passed');
}finally{
 if(child&&child.exitCode===null&&child.signalCode===null){const ended=once(child,'exit');child.kill();await ended;}
 assert.equal(resolve(artifact,'..'),parent);assert(artifact.startsWith(join(parent,'jadera-release-')));rmSync(artifact,{recursive:true,force:true,maxRetries:4,retryDelay:100});
}
