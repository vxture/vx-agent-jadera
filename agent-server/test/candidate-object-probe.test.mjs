import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {probe,binding}=createRequire(import.meta.url)('../../deploy/cloud/candidate-object-probe.cjs');
const bytes=Buffer.from('synthetic technical readiness');
const missing=()=>Object.assign(Error('private URL and credentials must not be printed'),{status:404,code:'NoSuchKey'});

test('Readiness uses the production FileService private no-overwrite OSS protocol',async()=>{
 const writes=[];
 const result=await probe({head:async()=>{throw missing();},put:async(key,value,options)=>writes.push({key,value,options}),get:async()=>({content:bytes})},'technical-only',bytes);
 assert.equal(result.objectReady,true);assert.equal(writes.length,1);assert.equal(writes[0].value,bytes);
 assert.deepEqual(writes[0].options.headers,{'x-oss-forbid-overwrite':'true','x-oss-object-acl':'private'});
});

test('Existing or concurrent technical object is verified without overwriting',async()=>{
 const forbidden=async()=>{throw Error('Must not write existing objects');};
 assert.equal((await probe({head:async()=>{},put:forbidden,get:async()=>({content:bytes})},'same',bytes)).objectReady,true);
 const concurrent=await probe({head:async()=>{throw missing();},put:async()=>{throw {status:409,code:'FileAlreadyExists'};},get:async()=>({content:bytes})},'same',bytes);
 assert.equal(concurrent.objectReady,true);
 const mismatch=await probe({head:async()=>{},put:forbidden,get:async()=>({content:Buffer.from('different')})},'same',bytes);
 assert.deepEqual(mismatch,{objectReady:false,stage:'integrity',http:null,providerCode:'CONTENT_MISMATCH'});
});

test('Failed HEAD, PUT and GET expose only bounded stage/status/code and never raw details',async()=>{
 for(const stage of ['head','put','get']){
  const leak='secret-value https://private.example/object';
  const denied=()=>{throw Object.assign(Error(leak),{status:403,code:'AccessDenied',requestId:leak});};
  const client={head:stage==='head'?denied:stage==='put'?async()=>{throw missing();}:async()=>{},put:stage==='put'?denied:async()=>{},get:stage==='get'?denied:async()=>({content:bytes})};
  assert.deepEqual(await probe(client,'technical',bytes),{objectReady:false,stage,http:403,providerCode:'AccessDenied'});
  client[stage]=async()=>{throw Object.assign(Error(leak),{status:900,code:leak});};
  const result=await probe(client,'technical',bytes);assert.equal(result.providerCode,'UNCLASSIFIED');assert.equal(result.http,null);assert(!JSON.stringify(result).includes(leak));
 }
});

test('Object key and bytes remain pinned to the original exact candidate plan',()=>{
 const plan='a'.repeat(64),technical='00000000-0000-4000-a000-000000000777',product='0b08ade1-a81b-4a82-b70f-99ca90df077f';
 const prefix='stable/files/candidate-'+plan.slice(0,24)+'/',body=Buffer.from('Jadera isolated candidate readiness '+plan);
 const record={key:prefix+[technical,technical,product,technical,'original'].join('/'),size:body.length,sha256:createHash('sha256').update(body).digest('hex')};
 const config={region:'oss-cn-beijing',bucket:'agent-jadera-stable',prefix,credentials:{accessKeyId:'synthetic',accessKeySecret:'synthetic'}};
 const env={JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify(config),JADERA_CLOUD_READINESS_OBJECT:JSON.stringify(record)};
 assert.equal(binding(env,plan).key,record.key);assert.deepEqual(binding(env,plan).bytes,body);
 for(const change of [{...record,key:record.key.replace(technical,'00000000-0000-4000-a000-000000000999')},{...record,size:0},{...record,sha256:'f'.repeat(64)}])assert.throws(()=>binding({...env,JADERA_CLOUD_READINESS_OBJECT:JSON.stringify(change)},plan));
 assert.throws(()=>binding(env,'main'));assert.throws(()=>binding({...env,JADERA_CLOUD_OBJECT_CONFIG:JSON.stringify({...config,prefix:'stable/files/'})},plan));
});
