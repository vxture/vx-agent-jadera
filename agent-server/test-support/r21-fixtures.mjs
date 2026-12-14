import pg from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import {startTestCluster,createTestDatabase,dropTestDatabase} from './pg-cluster.mjs';
import {readDdlPlan} from '../scripts/data-model.mjs';
import {scope,scoped,args} from './database-fixtures.mjs';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createExecutionRepository} from '../dist/execution/repository.js';
import {createExecutionWorker} from '../dist/execution/worker.js';

export const actions=['execution.read','execution.control','execution.work','project.read','project.write'];
export const registry=Object.freeze({synthetic:Object.freeze({version:'1',validatorVersion:'1',verify:(value)=>value.verified===true})});
export const settings={leaseMs:2000,heartbeatMs:100,pollMs:20,idleMs:2000,firstDataMs:2000,maxConcurrentPerScope:2,retryBaseMs:10};
export function command(operation,payload,rev='0',key=randomUUID()){
 return {schemaVersion:2,requestId:randomUUID(),idempotencyKey:key,expectedRevision:rev,operation,payload};
}
export function specs(inputs=[{}]){
 return inputs.map((input,i)=>({key:'step'+i,kind:'synthetic',handlerVersion:'1',validatorVersion:'1',dependencies:i?['step'+(i-1)]:[],input,maxAttempts:3}));
}
export async function environment(){
 const cluster=await startTestCluster(),name='jadera_r12_test_execution_'+randomBytes(4).toString('hex');
 const url=await createTestDatabase(cluster.adminUrl,name),admin=new pg.Client({connectionString:url});await admin.connect();
 try{for(const file of readDdlPlan()){await admin.query(file.sql);}}catch(e){await admin.end();await dropTestDatabase(cluster.adminUrl,name);await cluster.close();throw e;}
 const pw=randomBytes(24).toString('hex');await admin.query("ALTER ROLE jadera_svc PASSWORD '"+pw+"'");
 const u=new URL(url);u.username='jadera_svc';u.password=pw;const serviceUrl=u.href;
 const pools=[];
 return {admin,serviceUrl,cluster,
  /** @param {{steps?:ReturnType<typeof specs>,maxUnits?:number,binding?:{tenantId:string,workspaceId:string,productId:string,orgId?:string|null},grant?:Record<string,unknown>}} [options] */
  async fixture({steps=specs(),maxUnits=20,binding,grant={}}={}){
   const s=binding??{tenantId:randomUUID(),workspaceId:randomUUID(),productId:randomUUID()};
   const client=new pg.Client({connectionString:serviceUrl});await client.connect();
   let projectId,versionId;
   try{await scoped(client,s,async()=>{
    projectId=(await client.query("INSERT INTO proposal.projects(tenant_id,workspace_id,product_id,name,status) VALUES($1,$2,$3,'synthetic execution','draft') RETURNING id",args(s))).rows[0].id;
    versionId=(await client.query("INSERT INTO proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,name,status) VALUES($1,$2,$3,$4,'synthetic','draft') RETURNING id",[...args(s),projectId])).rows[0].id;
   });}finally{await client.end();}
   const getScope=()=>scope(s,{allowedActions:actions,expiresAtMs:Date.now()+10*60000,...grant});
   const identity=await getScope(),persistence=createPostgresPersistence({connectionString:serviceUrl,max:4});pools.push(persistence);
   const repository=createExecutionRepository(persistence,registry);
   const plan={projectId,versionId,target:'fixture',maxUnits,steps};
   return {binding:s,scope:identity,getScope,persistence,repository,plan,serviceUrl,
    start:()=>repository.control(identity,command('start',plan)),
    worker:(provider,opts={},hooks={})=>createExecutionWorker(persistence,provider,registry,{...settings,...opts},hooks)};
  },
  async closeFixtures(){for(const p of pools.splice(0)){await p.close();}},
  async close(){for(const p of pools.splice(0)){await p.close();}await admin.end();await dropTestDatabase(cluster.adminUrl,name);await cluster.close();}
 };
}
export function provider(){
 const records=new Map(),counts={execute:0,query:0};
 return {records,counts,querySupported:true,
  async execute(request,progress){
   counts.execute++;const value={verified:true,source:request.spec.key};
   records.set(request.attemptId,{kind:'success',value,receipt:'receipt-'+request.attemptId});
   await progress({textChars:12,reasoningChars:7,hasData:true,providerRequestId:request.attemptId});
   return records.get(request.attemptId);
  },
  async query(request){counts.query++;return records.get(request.attemptId)??{kind:'unknown',code:'NOT_FOUND'};}
 };
}
export async function until(fn,predicate,{timeout=10000}={}){
 const end=Date.now()+timeout;
 while(Date.now()<end){const v=await fn();if(predicate(v)){return v;}await new Promise(r=>setTimeout(r,20));}
 throw Error('Bounded acceptance condition not reached');
}
