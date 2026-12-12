import {fork} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

export async function processHarness(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jadera-r21-')),ledger=path.join(dir,'ledger.jsonl');
 const children=new Set(),evidence=[];
 const launch=(file)=>{
  const child=fork(new URL(file,import.meta.url),[],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true,execArgv:[]});
  children.add(child);child.on('exit',(code,signal)=>evidence.push({pid:child.pid,role:file.includes('provider')?'provider':'controller-or-worker',code,signal}));
  child.stderr.on('data',()=>{});return child;
 };
 const listen=(child)=>{
  const messages=[],waits=[];
  child.on('message',m=>{messages.push(m);for(const w of [...waits]){if(w.p(m)){waits.splice(waits.indexOf(w),1);clearTimeout(w.timer);w.resolve(m);}}});
  return p=>{const prior=messages.find(message=>p(message));if(prior)return Promise.resolve(prior);
   return new Promise((resolve,reject)=>{const w={p,resolve,timer:setTimeout(()=>{waits.splice(waits.indexOf(w),1);reject(Error('Process barrier timeout'));},10000)};waits.push(w);});};
 };
 const provider=launch('./r21-provider-process.mjs'),providerWait=listen(provider);
 provider.send({kind:'init',ledger});await providerWait(m=>m.kind==='ready');
 let next=0;const route=new Map();
 provider.on('message',m=>{const r=route.get(m.id);if(r&&r.child.connected){r.child.send({...m,id:r.id});}});
 const worker=async(f,config={})=>{
  const child=launch('./r21-worker-process.mjs'),wait=listen(child),exit=once(child,'exit');
  child.on('message',m=>{
   if(m.kind!=='call')return;
   const id=++next;route.set(id,{child,id:m.id});provider.send({...m,id,scenario:config.scenario??'success'});
  });
  // Credentials are sent via a private local IPC channel, never argv/log/evidence.
  child.send({kind:'init',url:f.serviceUrl,binding:f.binding,...config});
  return {child,wait,exit,async done(){const m=await wait(x=>x.kind==='done'||x.kind==='failed');assert.notEqual(m.kind,'failed',m.code);await exit;return m.result;},
   async kill(){if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await exit;}}};
 };
 return {worker,evidence,providerPid:provider.pid,ledger:()=>fs.readFileSync(ledger,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)),
  async close(){for(const c of children){if(c.exitCode===null&&c.signalCode===null){const end=once(c,'exit');c.kill('SIGKILL');await end;}}fs.rmSync(dir,{recursive:true,force:true});}};
}
