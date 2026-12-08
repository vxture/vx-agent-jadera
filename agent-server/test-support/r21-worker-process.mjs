import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createExecutionRepository} from '../dist/execution/repository.js';
import {createExecutionWorker} from '../dist/execution/worker.js';
import {scope} from './database-fixtures.mjs';
import {registry,settings,actions,command} from './r21-fixtures.mjs';
let serial=0;
const pending=new Map(),barriers=new Map();
process.on('message',m=>{
 if(m.kind==='continue'){barriers.get(m.phase)?.();return;}
 if(m.kind==='result'||m.kind==='failure'||m.kind==='progress'){
  const p=pending.get(m.id);if(!p)return;
  if(m.kind==='progress'){p.progress(m.progress).then(()=>boundary('receiving')).catch(p.reject);return;}
  pending.delete(m.id);if(m.kind==='failure'){p.reject(Error('Synthetic transport loss'));}else p.resolve(m.result);
 }
});
let config;
async function boundary(phase){
 process.send({kind:'boundary',phase});
 if(config.busyPhase===phase)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,config.busyMs??1600);
 if(config.barrier===phase)await new Promise(resolve=>barriers.set(phase,resolve));
}
process.once('message',async c=>{
 if(c.kind!=='init'){return;}config=c;
 const p=createPostgresPersistence({connectionString:c.url,max:2});
 try{
  const s=await scope(c.binding,{allowedActions:actions,expiresAtMs:Date.now()+600000});
  const repo=createExecutionRepository(p,registry);
  if(c.mode==='controller'){
   const result=await repo.control(s,command('start',c.plan));process.send({kind:'done',result});
  }else if(c.mode==='publisher'){
   const result=await repo.publishOne(s,'publisher',200,async()=>boundary('notification_sent'));
   process.send({kind:'done',result});
  }else{
   const rpc=(operation,request,progress=async()=>{})=>new Promise((resolve,reject)=>{
    const id=++serial;pending.set(id,{resolve,reject,progress});process.send({kind:'call',id,operation,request});
   });
   const provider={querySupported:c.querySupported!==false,execute:(r,progress)=>rpc('execute',r,progress),query:r=>rpc('query',r)};
   const worker=createExecutionWorker(p,provider,registry,{...settings,leaseMs:700,heartbeatMs:100},{boundary});
   const result=await worker.tick(s,c.owner??'child');process.send({kind:'done',result});
  }
 }catch(e){process.send({kind:'failed',code:e.code??'TEST_FAILURE'});}
 finally{await p.close();process.disconnect();}
});
