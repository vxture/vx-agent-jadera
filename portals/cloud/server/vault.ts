import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import Redis from 'ioredis';
import {CloudError} from '../../../agent-server/dist/errors.js';

/** Encrypted, expiring RP vault. No token enters the business database or browser. */
export function createVault(redis:Redis,key:Buffer,prefix:string){
 if(key.length!==32||!/^jadera:[a-z0-9_-]+:$/.test(prefix))throw Error('Invalid protected vault configuration');
 const location=(kind:string,id:string)=>prefix+kind+':'+createHash('sha256').update(id).digest('hex');
 const seal=(name:string,value:unknown)=>{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(name));const body=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url');};
 const open=<T>(name:string,value:string):T=>{try{const bytes=Buffer.from(value,'base64url');const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAAD(Buffer.from(name));decipher.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString());}catch{throw new CloudError('AUTH_EXPIRED');}};
 return {
  async putSession(id:string,platformSid:string,value:unknown){
   const name=location('session',id);
   return Number(await redis.eval("-- session-create\nif redis.call('get',KEYS[2]) then return 0 end; redis.call('set',KEYS[1],ARGV[1],'EX',3600); redis.call('sadd',KEYS[3],KEYS[1]); redis.call('expire',KEYS[3],3600); return 1",3,name,location('revoked-sid',platformSid),location('sid-index',platformSid),seal(name,value)))===1;
  },
  async sessionRevoked(platformSid:string){return await redis.get(location('revoked-sid',platformSid))!==null;},
  async revokeSessions(platformSid:string){
   return Number(await redis.eval("-- session-revoke\nredis.call('set',KEYS[1],'1','EX',86400); local sessions=redis.call('smembers',KEYS[2]); for _,name in ipairs(sessions) do redis.call('del',name) end; redis.call('del',KEYS[2]); return #sessions",2,location('revoked-sid',platformSid),location('sid-index',platformSid)));
  },
  async replaceSession(id:string,platformSid:string,expected:string,value:unknown){
   const name=location('session',id);
   return Number(await redis.eval("-- session-replace\nif redis.call('get',KEYS[2]) or redis.call('get',KEYS[1]) ~= ARGV[1] then return 0 end; redis.call('set',KEYS[1],ARGV[2],'EX',3600); redis.call('sadd',KEYS[3],KEYS[1]); redis.call('expire',KEYS[3],3600); return 1",3,name,location('revoked-sid',platformSid),location('sid-index',platformSid),expected,seal(name,value)))===1;
  },
  async put(kind:string,id:string,value:unknown,seconds:number){const name=location(kind,id);await redis.set(name,seal(name,value),'EX',seconds);},
  async read<T>(kind:string,id:string):Promise<T|null>{const name=location(kind,id),raw=await redis.get(name);return raw?open<T>(name,raw):null;},
  async snapshot<T>(kind:string,id:string){const name=location(kind,id),raw=await redis.get(name);return raw?{raw,value:open<T>(name,raw)}:null;},
  async inspect<T>(kind:'office-wake'|'tender-wake'|'delivery-wake'|'content-wake',id:string){const name=location(kind,id),raw=await redis.get(name);if(!raw)return {raw:null,value:null};try{const value=open<T>(name,raw);if(!value||typeof value!=='object'||!('reference' in value)||typeof value.reference!=='string'||!value.reference||value.reference.length>256)return {raw,value:null};return {raw,value};}catch(error){if(error instanceof CloudError&&error.code==='AUTH_EXPIRED')return {raw,value:null};throw error;}},
  async discard(kind:'office-wake'|'tender-wake'|'delivery-wake'|'content-wake',id:string,expected:string|null,index:string,member:string){
   if(!index.startsWith(prefix))throw Error('Wake index escapes protected namespace');
   return Number(await redis.eval("if (redis.call('get',KEYS[1]) or '') ~= ARGV[1] then return 0 end; redis.call('srem',KEYS[2],ARGV[2]); redis.call('del',KEYS[1]); return 1",2,location(kind,id),index,expected??'',member))===1;
  },
  async replace(kind:string,id:string,expected:string,value:unknown,seconds:number){
   const name=location(kind,id);
   return Number(await redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then redis.call('set',KEYS[1],ARGV[2],'EX',ARGV[3]); return 1 else return 0 end",1,name,expected,seal(name,value),seconds))===1;
  },
  async take<T>(kind:string,id:string):Promise<T|null>{const name=location(kind,id),raw=await redis.getdel(name);return raw?open<T>(name,raw):null;},
  async remove(kind:string,id:string){await redis.del(location(kind,id));},
  async locked<T>(id:string,work:()=>Promise<T>,waitMs=0):Promise<T>{
   if(!Number.isSafeInteger(waitMs)||waitMs<0||waitMs>30000)throw Error('Invalid credential wait');
   const name=location('lock',id),owner=randomBytes(24).toString('hex');
   // Covers the bounded token and JWKS network requests plus Redis I/O.
   const deadline=Date.now()+waitMs;
   while(await redis.set(name,owner,'EX',60,'NX')!=='OK'){
    if(waitMs===0)throw Error('Credential rotation is in progress');
    const remaining=deadline-Date.now();if(remaining<=0)throw new CloudError('DEPENDENCY_UNAVAILABLE','identity');
    await new Promise(r=>setTimeout(r,Math.min(100,remaining)));
   }
   try{return await work();}finally{await redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",1,name,owner);}
  },
 };
}
