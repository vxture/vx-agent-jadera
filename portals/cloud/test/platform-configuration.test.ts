import test from 'node:test';import assert from 'node:assert/strict';
import {platformConfiguration} from '../server/platform-configuration';
import {createHttpPort} from '../../../agent-server/dist/platform/http.js';
test('Shared admission accepts only the explicitly configured encrypted mesh host and registered port',()=>{
 const base={JADERA_CLOUD_ORIGIN:'https://jadera.ruyin.work',JADERA_CLOUD_PLATFORM_ORIGIN:'http://100.76.0.1:8080',JADERA_CLOUD_PLATFORM_MESH_HOST:'100.76.0.1'},config=platformConfiguration(base);assert.equal(config.origin,base.JADERA_CLOUD_PLATFORM_ORIGIN);assert.deepEqual(config.encryptedMeshHosts,['100.76.0.1']);assert(createHttpPort(config.origin,config));
 for(const change of [{JADERA_CLOUD_PLATFORM_MESH_HOST:undefined},{JADERA_CLOUD_PLATFORM_MESH_HOST:'100.76.0.2'},{JADERA_CLOUD_PLATFORM_ORIGIN:'http://100.76.0.1:3130'},{JADERA_CLOUD_PLATFORM_ORIGIN:'http://10.0.0.1:8080',JADERA_CLOUD_PLATFORM_MESH_HOST:'10.0.0.1'},{JADERA_CLOUD_PLATFORM_ORIGIN:'http://100.128.0.1:8080',JADERA_CLOUD_PLATFORM_MESH_HOST:'100.128.0.1'},{JADERA_CLOUD_PLATFORM_ORIGIN:'http://public.invalid:8080'},{JADERA_CLOUD_PLATFORM_ORIGIN:'https://user:secret@platform.invalid'}])assert.throws(()=>platformConfiguration({...base,...change}));
 assert.equal(platformConfiguration({JADERA_CLOUD_ORIGIN:base.JADERA_CLOUD_ORIGIN,JADERA_CLOUD_PLATFORM_ORIGIN:'https://platform.invalid'}).loopbackTest,false);
});
