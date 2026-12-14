import test from 'node:test';
import assert from 'node:assert/strict';
import {capabilityConfiguration} from '../server/capability-configuration';
import {createHttpPort} from '../../../agent-server/dist/platform/http.js';
test('Atlas and Runos accept only their explicit registered mesh host and service port',()=>{
 const base={JADERA_CLOUD_ORIGIN:'https://jadera.ruyin.work'};
 for(const [service,port] of [['atlas',3100],['runos',3120]] as const){
  const key='JADERA_CLOUD_'+service.toUpperCase(),env={...base,[key+'_ORIGIN']:'http://100.76.219.48:'+port,[key+'_MESH_HOST']:'100.76.219.48'},config=capabilityConfiguration(service,env);assert.deepEqual(config.encryptedMeshHosts,['100.76.219.48']);assert.doesNotThrow(()=>createHttpPort(config.origin,config));
  for(const patch of [{[key+'_MESH_HOST']:undefined},{[key+'_MESH_HOST']:'100.76.219.49'},{[key+'_ORIGIN']:'http://100.76.219.48:80'},{[key+'_ORIGIN']:'http://100.63.219.48:'+port},{[key+'_ORIGIN']:'http://10.0.0.1:'+port},{[key+'_ORIGIN']:'http://example.com:'+port},{[key+'_ORIGIN']:'http://100.76.219.48:'+port+'/v1'},{[key+'_ORIGIN']:'http://user:password@100.76.219.48:'+port},{[key+'_ORIGIN']:'http://100.76.219.48:'+port+'?url=x'}])assert.throws(()=>capabilityConfiguration(service,{...env,...patch}));
  const secure=capabilityConfiguration(service,{...base,[key+'_ORIGIN']:'https://capability.example'});assert.equal(secure.loopbackTest,false);assert.throws(()=>capabilityConfiguration(service,{...base,[key+'_ORIGIN']:'https://capability.example',[key+'_MESH_HOST']:'100.76.219.48'}));
  assert.equal(capabilityConfiguration(service,{JADERA_CLOUD_ORIGIN:'http://127.0.0.1:4070',[key+'_ORIGIN']:'http://127.0.0.1:12345'}).loopbackTest,true);
 }
});
