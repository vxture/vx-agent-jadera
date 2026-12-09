import OSS from 'ali-oss';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createFileService} from '../dist/files/service.js';
import {createStoreWithClient} from '../dist/objects/oss.js';
import {createWritingWorkflow} from '../dist/writing/workflow.js';
import {scope} from './database-fixtures.mjs';import {actions} from './r31-fixtures.mjs';import {settings} from './r21-fixtures.mjs';import {writingServices} from './r34-fixtures.mjs';
import {queryStatement} from '../dist/persistence/session.js';
process.on('message',async c=>{
 const persistence=createPostgresPersistence({connectionString:c.url});const files=createFileService(persistence,createStoreWithClient(new OSS({region:'oss-cn-beijing',bucket:'r13-test-only',endpoint:c.oss,cname:true,authorizationV4:true,accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential',retryMax:0}),'r13-acceptance/fixture/'));
 try{const services=writingServices(),getScope=()=>scope(c.binding,{allowedActions:actions}),workflow=createWritingWorkflow({persistence,files,getScope,services,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{},boundary:async(phase,attemptId)=>{if(phase!==c.stopAt)return;if(c.stepKind){const kind=await persistence.transaction(await getScope(),'execution.read',async t=>{const attempts=(await queryStatement(t,'exAttempts',[c.runId])).rows,a=attempts.find(a=>a.id===attemptId),steps=(await queryStatement(t,'exSteps',[c.runId])).rows;return steps.find(s=>s.id===a?.step_id)?.kind;});if(kind!==c.stepKind)return;}process.send({kind:'boundary',phase,modelCalls:services.calls.length});await new Promise(()=>{});}});for(let i=0;i<(c.stepKind||c.stopAt==='human_wait'?30:1);i++){if(!await workflow.tick('r34_child'))break;}if(c.stopAt==='human_wait'){const v=await workflow.read(c.projectId,c.versionId);process.send({kind:'boundary',phase:'human_wait',state:v.execution.state,modelCalls:services.calls.length});await new Promise(()=>{});}process.send({kind:'done'});}catch(e){process.send({kind:'error',code:e.code??'UNEXPECTED'});}finally{await persistence.close();process.disconnect();}
});
