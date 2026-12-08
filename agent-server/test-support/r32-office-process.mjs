import OSS from 'ali-oss';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createStoreWithClient} from '../dist/objects/oss.js';
import {createFileService} from '../dist/files/service.js';
import {createOfficeWorkspace} from '../dist/documents/office.js';
import {createOfficeClient} from '../dist/capabilities/office.js';
import {createHttpPort} from '../dist/platform/http.js';
import {scope} from './database-fixtures.mjs';
import {actions} from './r31-fixtures.mjs';
import {settings} from './r21-fixtures.mjs';
import {createExecutionRepository} from '../dist/execution/repository.js';
let seq=0;const waiters=new Map();
const rpc=(kind,args)=>new Promise(resolve=>{const id=++seq;waiters.set(id,resolve);process.send({kind,args,id});});
process.on('message',async c=>{
 if(c.kind==='rpc'){waiters.get(c.id)?.(c.value);waiters.delete(c.id);return;}
 if(c.kind!=='init')return;
 const persistence=createPostgresPersistence({connectionString:c.url,observeFailure:code=>process.send({kind:'databaseFailure',code})});
 try{
  const sdk=new OSS({region:'oss-cn-beijing',bucket:'r13-test-only',endpoint:c.oss,cname:true,authorizationV4:true,accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential',timeout:1500,retryMax:0});
  const files=createFileService(persistence,createStoreWithClient(sdk,'r13-acceptance/fixture/')),http=createHttpPort(c.office,{loopbackTest:true});
  const workspace=createOfficeWorkspace({persistence,files,origin:'https://synthetic.jadera.invalid',office:createOfficeClient(http,http,{documentOrigin:c.office,callbackOrigin:c.office}),vault:{put:(...args)=>rpc('put',args),read:(...args)=>rpc('read',args)},authority:async ref=>{if(ref!=='fixture-credential')throw Error('invalid fixture reference');return {scope:await scope(c.binding,{allowedActions:actions}),token:async()=> 'office-fixture'};},worker:settings,observeFailure:code=>process.send({kind:'officeFailure',code}),boundary:async(phase,operationId)=>{if(phase===c.barrier&&operationId===c.operationId){process.send({kind:'barrier',phase,operationId});await new Promise(()=>{});}}});
  const execution=createExecutionRepository(persistence,{}),deadline=Date.now()+15000;let worked=0,lastState='not_read';
  while(Date.now()<deadline){
   if(await workspace.tick('fixture-credential','process-'+process.pid))worked++;
   const snapshot=await execution.read(await scope(c.binding,{allowedActions:actions}),c.runId);lastState=snapshot.state;
   if(lastState==='succeeded'){if(c.barrier)throw Object.assign(Error('target barrier was missed'),{code:'TARGET_BARRIER_MISSED'});process.send({kind:'done',worked,runId:c.runId});return;}
   if(['failed','cancelled','stale','unknown_outcome','authorization_required'].includes(lastState))throw Object.assign(Error('target did not complete'),{code:'TARGET_'+lastState.toUpperCase()});
   await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Object.assign(Error('target did not reach expected condition'),{code:'TARGET_WAIT_'+lastState.toUpperCase()});
 }catch(e){process.send({kind:'failed',code:e.code??'UNEXPECTED'});process.exitCode=1;}
 finally{await persistence.close();process.disconnect();}
});
