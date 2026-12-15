import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import OSS from 'ali-oss';
import {collectBytes,bytesContent} from '../dist/objects/integrity.js';
import {createOssStore,createStoreWithClient} from '../dist/objects/oss.js';
import {authorizeScope} from '../dist/scope.js';
const code=c=>e=>e?.code===c,sha=b=>createHash('sha256').update(b).digest('hex');
test('bounded file reader preserves zero and binary bytes and rejects digest/length/type faults',async()=>{
 for(const b of [Buffer.alloc(0),Buffer.from([0,255,1,13,10])])assert.deepEqual(await collectBytes(bytesContent(b),b.length,sha(b)),b);
 await assert.rejects(collectBytes(bytesContent(Buffer.from('a')),1,'0'.repeat(64)),code('FILE_INTEGRITY_FAILED'));
 await assert.rejects(collectBytes(bytesContent(Buffer.from('a')),0,sha(Buffer.alloc(0))),code('FILE_INTEGRITY_FAILED'));
 await assert.rejects(collectBytes((async function*(){yield 'text';})(),4,sha('text')),code('FILE_INTEGRITY_FAILED'));
});
test('file stream inactivity is bounded and closes the iterator',async()=>{
 let closed=false;const body={[Symbol.asyncIterator](){return {next:()=>new Promise(()=>{}),async return(){closed=true;return {done:true};}};}};
 await assert.rejects(collectBytes(body,1,'0'.repeat(64),10),code('OBJECT_FAILED'));assert(closed);
});
test('production OSS composition rejects arbitrary region/bucket/key scope before egress',()=>{
 const options={region:'oss-cn-beijing',bucket:'agent-jadera-stable',prefix:'r13-acceptance/random/',credentials:{accessKeyId:'fixture',accessKeySecret:'fixture'}};
 for(const changed of [{prefix:'../'}, {prefix:'a//b/'},{bucket:'../bucket'},{region:'https://evil.invalid'},{timeoutMs:0}])assert.throws(()=>createOssStore({...options,...changed},OSS),code('CONTRACT_INVALID'));
});
test('forged Scope never reaches the SDK',async()=>{
 let calls=0;const store=createStoreWithClient({async put(){calls++;},async getStream(){calls++;},async delete(){calls++;}},'r13-acceptance/test/');
 const s={tenantId:randomUUID(),workspaceId:randomUUID(),productId:randomUUID()};
 await assert.rejects(store.put(s,randomUUID(),Buffer.alloc(0),'text/plain'),code('SCOPE_INVALID'));
 await assert.rejects(store.read(s,randomUUID()),code('SCOPE_INVALID'));await assert.rejects(store.remove(s,randomUUID()),code('SCOPE_INVALID'));assert.equal(calls,0);
});
test('object store rejects key traversal and expired issued scopes without SDK effects',async()=>{
 const binding={tenantId:randomUUID(),workspaceId:randomUUID(),productId:randomUUID()};
 const scope=await authorizeScope({configured:true,async authenticate(){return {...binding,actor:{kind:'user',id:'fixture'},mode:'obo',allowedActions:['file.read'],authzRevision:1,expiresAtMs:Date.now()+60_000};}},{value:'fixture'},{workspaceId:binding.workspaceId,productId:binding.productId,action:'file.read'});
 let calls=0;const store=createStoreWithClient({async getStream(){calls++;throw Error('must not be called');}},'r13-acceptance/test/');
 assert.throws(()=>store.key(scope,'../../bad'),code('CONTRACT_INVALID'));
 const now=Date.now;try{Date.now=()=>now()+120_000;await assert.rejects(store.read(scope,randomUUID()),code('AUTH_EXPIRED'));}finally{Date.now=now;}
 assert.equal(calls,0);
});
