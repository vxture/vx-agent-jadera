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
let seq=0;const waiters=new Map();
const rpc=(kind,args)=>new Promise(resolve=>{const id=++seq;waiters.set(id,resolve);process.send({kind,args,id});});
process.on('message',async c=>{
 if(c.kind==='rpc'){waiters.get(c.id)?.(c.value);waiters.delete(c.id);return;}
 if(c.kind!=='init')return;
 const persistence=createPostgresPersistence({connectionString:c.url});
 try{
  const sdk=new OSS({region:'oss-cn-beijing',bucket:'r13-test-only',endpoint:c.oss,cname:true,authorizationV4:true,accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential',timeout:1500,retryMax:0});
  const files=createFileService(persistence,createStoreWithClient(sdk,'r13-acceptance/fixture/')),http=createHttpPort(c.office,{loopbackTest:true});
  const workspace=createOfficeWorkspace({persistence,files,origin:'https://synthetic.jadera.invalid',office:createOfficeClient(http,http,{documentOrigin:c.office,callbackOrigin:c.office}),vault:{put:(...args)=>rpc('put',args),read:(...args)=>rpc('read',args)},authority:async ref=>{if(ref!=='fixture-credential')throw Error('invalid fixture reference');return {scope:await scope(c.binding,{allowedActions:actions}),token:async()=> 'office-fixture'};},worker:settings,boundary:async(phase,operationId)=>{if(phase===c.barrier){process.send({kind:'barrier',phase,operationId});await new Promise(()=>{});}}});
  let worked=0;for(let i=0;i<16;i++){if(!await workspace.tick('fixture-credential','process-'+process.pid))break;worked++;}process.send({kind:'done',worked});
 }catch(e){process.send({kind:'failed',code:e.code??'UNEXPECTED'});process.exitCode=1;}
 finally{await persistence.close();process.disconnect();}
});
