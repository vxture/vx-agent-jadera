import OSS from 'ali-oss';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createFileService} from '../dist/files/service.js';
import {createStoreWithClient} from '../dist/objects/oss.js';
import {createTenderWorkflow} from '../dist/tender/workflow.js';
import {scope} from './database-fixtures.mjs';
import {actions} from './r31-fixtures.mjs';
import {settings} from './r21-fixtures.mjs';
import {syntheticServices} from './r33-fixtures.mjs';
process.on('message',async c=>{
 const persistence=createPostgresPersistence({connectionString:c.url});
 const files=createFileService(persistence,createStoreWithClient(new OSS({region:'oss-cn-beijing',bucket:'r13-test-only',endpoint:c.oss,cname:true,authorizationV4:true,accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential',retryMax:0}),'r13-acceptance/fixture/'));
 try{const services=syntheticServices(c.flags??{}),workflow=createTenderWorkflow({persistence,files,getScope:()=>scope(c.binding,{allowedActions:actions}),services,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{},boundary:async phase=>{if(phase===c.stopAt){process.send({kind:'boundary',phase,modelCalls:services.calls.model});await new Promise(()=>{});}}});await workflow.tick('r33_child');if(c.stopAt==='human_wait'){await workflow.tick('r33_child');const v=await workflow.read(c.projectId,c.versionId);process.send({kind:'boundary',phase:'human_wait',state:v.execution.state,modelCalls:services.calls.model});await new Promise(()=>{});}process.send({kind:'done'});}
 catch(e){process.send({kind:'error',code:e.code??'UNEXPECTED'});}
 finally{await persistence.close();process.disconnect();}
});
