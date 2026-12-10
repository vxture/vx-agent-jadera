import OSS from 'ali-oss';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createFileService} from '../dist/files/service.js';
import {createStoreWithClient} from '../dist/objects/oss.js';
import {createContentWorkflow} from '../dist/content/workflow.js';
import {queryStatement} from '../dist/persistence/session.js';
import {scope} from './database-fixtures.mjs';
import {actions} from './r31-fixtures.mjs';
import {settings} from './r21-fixtures.mjs';
import {syntheticServices} from './r33-fixtures.mjs';
import {writingServices} from './r34-fixtures.mjs';
process.once('message',async c=>{
 const persistence=createPostgresPersistence({connectionString:c.url}),getScope=()=>scope(c.binding,{allowedActions:actions}),files=createFileService(persistence,createStoreWithClient(new OSS({region:'oss-cn-beijing',bucket:'r13-test-only',endpoint:c.oss,cname:true,authorizationV4:true,accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential',retryMax:0}),'r13-acceptance/fixture/'));
 const tender=syntheticServices(),writing=writingServices({evidence:true}),services={...tender,atlas:(...args)=>{const v=JSON.parse(args[0].messages[1].content);return (v.content||Array.isArray(v.evidence)?writing:tender).atlas(...args);}};
 try{const workflow=createContentWorkflow({persistence,files,getScope,services,endpointCode:'fixture',providerVersion:'content-1',purpose:'acceptance',budget:{calls:40,input:1000000,output:100000,providers:{atlas:39,runos:1}},worker:{...settings,retryBaseMs:10},authorizeCost:async()=>{},boundary:async(phase,attemptId)=>{
  if(phase!==c.stopAt)return;if(c.rootOnly){const found=await persistence.transaction(await getScope(),'execution.read',async t=>(await queryStatement(t,'exAttempts',[c.runId])).rows.some(a=>a.id===attemptId));if(!found)return;}
  process.send({kind:'boundary',phase});await new Promise(()=>{});
 }});for(let i=0;i<100;i++){await workflow.tick('content-process');await new Promise(r=>setTimeout(r,25));}process.send({kind:'done'});}catch(e){process.send({kind:'error',code:e.code??'UNEXPECTED'});}finally{await persistence.close();process.disconnect();}
});
