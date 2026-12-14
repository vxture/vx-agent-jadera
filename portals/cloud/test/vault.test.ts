import test from 'node:test';
import assert from 'node:assert/strict';
import Redis from 'ioredis';
import {randomBytes} from 'node:crypto';
import {createVault} from '../server/vault';
import {localResp} from '../test-support/resp';

test('platform logout revokes every bound session and prevents callback or refresh resurrection',async()=>{
 const fixture=process.env.R31_REDIS_URL?null:await localResp(),redis=new Redis(process.env.R31_REDIS_URL??fixture!.url),vault=createVault(redis,randomBytes(32),'jadera:logout_'+randomBytes(6).toString('hex')+':');
 try{
  assert(await vault.putSession('browser-a','device-a',{private:'a'}));assert(await vault.putSession('browser-b','device-a',{private:'b'}));assert(await vault.putSession('browser-c','device-b',{private:'c'}));
  const previous=await vault.snapshot('session','browser-a');assert(previous);assert.equal(await vault.revokeSessions('device-a'),2);assert(await vault.sessionRevoked('device-a'));assert.equal(await vault.read('session','browser-a'),null);assert.equal(await vault.read('session','browser-b'),null);
  assert.equal(await vault.replaceSession('browser-a','device-a',previous.raw,{private:'refreshed'}),false);assert.equal(await vault.putSession('late-callback','device-a',{private:'late'}),false);assert.equal(await vault.revokeSessions('device-a'),0);assert.deepEqual(await vault.read('session','browser-c'),{private:'c'});assert.equal(await vault.sessionRevoked('device-b'),false);
 }finally{await redis.quit();await fixture?.close();}
});
test('encrypted sessions are scoped, one-use, and cannot resurrect after logout',async()=>{
 const fixture=process.env.R31_REDIS_URL?null:await localResp(),redis=new Redis(process.env.R31_REDIS_URL??fixture!.url),key=randomBytes(32),vault=createVault(redis,key,'jadera:test_'+randomBytes(6).toString('hex')+':');
 try{
  await vault.put('login','state',{nonce:'synthetic-private'},60);const taken=await Promise.all([vault.take('login','state'),vault.take('login','state')]);assert.equal(taken.filter(Boolean).length,1);
  await vault.put('session','user',{refresh:'synthetic-private'},60);const snapshot=await vault.snapshot<{refresh:string}>('session','user');assert(snapshot);assert(!snapshot.raw.includes('synthetic-private'));
  assert.equal(await vault.replace('session','user','incorrect',{refresh:'replacement'},60),false);
  await vault.remove('session','user');assert.equal(await vault.replace('session','user',snapshot.raw,{refresh:'replacement'},60),false);assert.equal(await vault.read('session','user'),null);
  let entered!:()=>void,release!:()=>void;const started=new Promise<void>(r=>entered=r),hold=new Promise<void>(r=>release=r);const work=vault.locked('rotation',async()=>{entered();await hold;return 1;});await started;await assert.rejects(vault.locked('rotation',async()=>2));release();assert.equal(await work,1);
  let opened!:()=>void,unlock!:()=>void;const owned=new Promise<void>(r=>opened=r),held=new Promise<void>(r=>unlock=r);let secondEntered=false;
  const owner=vault.locked('waiting',async()=>{opened();await held;return 1;});await owned;const waiter=vault.locked('waiting',async()=>{secondEntered=true;return 2;},1000);
  try{await assert.rejects(vault.locked('waiting',async()=>3,20),{code:'DEPENDENCY_UNAVAILABLE'});assert.equal(secondEntered,false);}finally{unlock();}
  assert.deepEqual(await Promise.all([owner,waiter]),[1,2]);await assert.rejects(vault.locked('invalid-wait',async()=>1,30001));
  const oldPrefix='jadera:rotation_'+randomBytes(6).toString('hex')+':',stale=createVault(redis,randomBytes(32),oldPrefix),replacement=createVault(redis,randomBytes(32),oldPrefix);await stale.put('session','old',{reference:'old-key'},60);await assert.rejects(replacement.read('session','old'),{code:'AUTH_EXPIRED'});await replacement.put('session','fresh',{reference:'current-key'},60);assert.deepEqual(await replacement.read('session','fresh'),{reference:'current-key'});await replacement.remove('session','old');await replacement.remove('session','fresh');
 }finally{await redis.quit();await fixture?.close();}
});

test('wake cleanup compares the inspected encryption revision atomically',async()=>{
 const fixture=process.env.R31_REDIS_URL?null:await localResp(),redis=new Redis(process.env.R31_REDIS_URL??fixture!.url),prefix='jadera:wake_'+randomBytes(6).toString('hex')+':',vault=createVault(redis,randomBytes(32),prefix),index=prefix+'index';
 try{
  await vault.put('tender-wake','reference',{reference:'old'},60);await redis.sadd(index,'reference');const old=await vault.inspect<{reference:string}>('tender-wake','reference');assert(old.raw);
  await vault.put('tender-wake','reference',{reference:'new'},60);await redis.sadd(index,'reference');assert.equal(await vault.discard('tender-wake','reference',old.raw,index,'reference'),false);assert.deepEqual(await vault.read('tender-wake','reference'),{reference:'new'});assert((await redis.smembers(index)).includes('reference'));
  const current=await vault.inspect<{reference:string}>('tender-wake','reference');assert.equal(await vault.discard('tender-wake','reference',current.raw,index,'reference'),true);assert.equal(await vault.read('tender-wake','reference'),null);
  const absent=await vault.inspect('tender-wake','reference');await vault.put('tender-wake','reference',{reference:'restarted'},60);await redis.sadd(index,'reference');assert.equal(await vault.discard('tender-wake','reference',absent.raw,index,'reference'),false);
  const otherKey=createVault(redis,randomBytes(32),prefix),invalid=await otherKey.inspect('tender-wake','reference');assert.equal(invalid.value,null);assert(invalid.raw);assert.equal(await otherKey.discard('tender-wake','reference',invalid.raw,index,'reference'),true);await vault.put('tender-wake','reference',{wrong:'shape'},60);assert.equal((await vault.inspect('tender-wake','reference')).value,null);await vault.remove('tender-wake','reference');
 }finally{await redis.del(index);await redis.quit();await fixture?.close();}
});
