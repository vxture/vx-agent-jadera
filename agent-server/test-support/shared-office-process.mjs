import OSS from 'ali-oss';
import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createStoreWithClient} from '../dist/objects/oss.js';
import {createFileService} from '../dist/files/service.js';
import {createHttpPort} from '../dist/platform/http.js';
import {createSharedOfficeClient} from '../dist/capabilities/documents.js';
import {createDocumentEventVerifier} from '../dist/capabilities/document-events.js';
import {createDocumentResourceGrants} from '../dist/documents/resource-grant.js';
import {createSharedOfficeWorkspace} from '../dist/documents/shared-office.js';
import {settings} from './r21-fixtures.mjs';
process.once('message',async c=>{
 const persistence=createPostgresPersistence({connectionString:c.url});
 try{
  const sdk=new OSS({region:'oss-cn-beijing',bucket:'r13-test-only',endpoint:c.oss,cname:true,authorizationV4:true,accessKeyId:'fixture-id',accessKeySecret:'fixture-not-a-credential',timeout:1500,retryMax:0}),files=createFileService(persistence,createStoreWithClient(sdk,'r13-acceptance/fixture/')),http=createHttpPort(c.office,{loopbackTest:true}),office=createSharedOfficeClient(http,http,{documentOrigin:c.office,engineOrigin:c.office});
  const workspace=createSharedOfficeWorkspace({persistence,files,office,events:createDocumentEventVerifier({issuer:c.office,product:'jadera',publicKeys:office.publicKeys}),grants:createDocumentResourceGrants(c.key),origin:'https://synthetic.jadera.invalid',channel:'stable',authority:async()=>{throw Error('No browser login in callback process');},worker:settings,boundary:async phase=>{if(phase===c.barrier){process.send({kind:'barrier',phase});await new Promise(()=>{});}}});
  const ack=await workspace.receive(c.token,Buffer.from(c.raw,'base64'),c.headers);process.send({kind:'done',saved:ack.saved});
 }catch(e){process.send({kind:'failed',code:e.code??'UNEXPECTED'});}
 finally{await persistence.close();process.disconnect();}
});
