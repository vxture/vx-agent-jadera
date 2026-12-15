import {createHash} from 'node:crypto';
import {probePostgresReadiness} from '../../../agent-server/dist/persistence/postgres.js';
import Redis from 'ioredis';
import OSS from 'ali-oss';
import {documentServiceOrigin} from './document-configuration';
import {platformConfiguration} from './platform-configuration';
import {identityConfiguration} from './identity-configuration';
import {capabilityConfiguration} from './capability-configuration';
import {releaseMode} from './release-mode';
import {aiReadiness} from './ai-policy';

type Environment=Record<string,string|undefined>;
type Probe=()=>Promise<void>;
function validConfiguration(env:Environment){
 try{
  if(releaseMode(env)==='invalid')return false;
  documentServiceOrigin(env);
  platformConfiguration(env);
  identityConfiguration(env);
  for(const service of ['atlas','runos'] as const)if(env['JADERA_CLOUD_'+service.toUpperCase()+'_ORIGIN'])capabilityConfiguration(service,env);
  const origin=new URL(env.JADERA_CLOUD_ORIGIN!),local=origin.hostname==='127.0.0.1';
  for(const name of ['ORIGIN','ISSUER']){const u=new URL(env['JADERA_CLOUD_'+name]!);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.protocol!=='https:'&&!(local&&u.hostname==='127.0.0.1'&&u.protocol==='http:'))return false;}
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(env.JADERA_CLOUD_PRODUCT_ID!)||!/^[a-f0-9]{64}$/i.test(env.JADERA_CLOUD_SESSION_KEY!))return false;
  const c=JSON.parse(env.JADERA_CLOUD_OBJECT_CONFIG!);if(!/^[a-z0-9][a-z0-9/_-]{0,160}\/$/.test(c.prefix)||c.prefix.includes('//')||!c.credentials?.accessKeyId||!c.credentials?.accessKeySecret)return false;
  return true;
 }catch{return false;}
}
export function liveness(env:Environment=process.env){return {status:'ok',product:'jadera',runtime:'independent-cloud',version:env.APP_VERSION??'dev',revision:env.GIT_SHA??'unknown',buildTime:env.BUILD_TIME??'unknown'};}
export async function inspectReadiness(env:Environment,probes:Record<'postgres'|'redis'|'objects',Probe>){
 const required=['JADERA_CLOUD_ORIGIN','JADERA_CLOUD_ISSUER','JADERA_CLOUD_PLATFORM_ORIGIN','JADERA_CLOUD_CLIENT_SECRET','JADERA_CLOUD_PRODUCT_ID','JADERA_CLOUD_DATABASE_URL','JADERA_CLOUD_REDIS_URL','JADERA_CLOUD_SESSION_KEY','JADERA_CLOUD_OBJECT_CONFIG','JADERA_CLOUD_READINESS_OBJECT','JADERA_CLOUD_PROVISION_WEBHOOK_SECRET'];
 const present=required.every(k=>typeof env[k]==='string'&&!!env[k]),configured=present&&validConfiguration(env);
 const states:Record<string,string>={configuration:configured?'ready':present?'invalid':'missing'};
 if(configured){const results=await Promise.allSettled(Object.entries(probes).map(async([name,probe])=>{await probe();return name;}));for(const [i,result] of results.entries())states[Object.keys(probes)[i]!]=result.status==='fulfilled'?'ready':'unavailable';}
 let office='not_configured';try{if(documentServiceOrigin(env))office='configured_not_attested';}catch{office='invalid';}
 return {status:Object.values(states).every(s=>s==='ready')?'ready':'unavailable',product:'jadera',runtime:'independent-cloud',revision:env.GIT_SHA??'unknown',releaseMode:releaseMode(env),dependencies:states,capabilities:{office,ai:aiReadiness(env),conversion:'not_configured'}};
}
export async function readiness(env:Environment=process.env){
 return inspectReadiness(env,{
  postgres:async()=>{await probePostgresReadiness({connectionString:env.JADERA_CLOUD_DATABASE_URL!});},
  redis:async()=>{const redis=new Redis(env.JADERA_CLOUD_REDIS_URL!,{lazyConnect:true,maxRetriesPerRequest:0,connectTimeout:2500,commandTimeout:3000,retryStrategy:()=>null});redis.on('error',()=>{});try{if(await redis.ping()!=='PONG')throw Error('redis');}finally{redis.disconnect();}},
  objects:async()=>{const c=JSON.parse(env.JADERA_CLOUD_OBJECT_CONFIG!),probe=JSON.parse(env.JADERA_CLOUD_READINESS_OBJECT!);if(!/^oss-cn-[a-z0-9-]+$/.test(c.region)||typeof probe.key!=='string'||!probe.key.startsWith(c.prefix)||!/^[a-f0-9]{64}$/.test(probe.sha256)||!Number.isSafeInteger(probe.size)||probe.size<1||probe.size>65536||probe.key.includes('..'))throw Error('object');const parts=probe.key.slice(c.prefix.length).split('/');if(parts.length!==5||parts[2]!==env.JADERA_CLOUD_PRODUCT_ID||parts[4]!=='original'||parts.slice(0,4).some((s:string)=>!/^[a-f0-9-]{36}$/.test(s)))throw Error('binding');const origin=new URL(env.JADERA_CLOUD_ORIGIN!);if(c.fixtureOrigin&&(origin.hostname!=='127.0.0.1'||new URL(c.fixtureOrigin).hostname!=='127.0.0.1'))throw Error('fixture');const oss=new OSS({region:c.region,bucket:c.bucket,secure:!c.fixtureOrigin,timeout:4000,retryMax:0,authorizationV4:true,...c.credentials,...(c.fixtureOrigin?{endpoint:c.fixtureOrigin,cname:true}:{})});const head=await oss.head(probe.key);if(Number((head.res.headers as Record<string,string>)['content-length'])!==probe.size)throw Error('size');const file=await oss.get(probe.key,{headers:{Range:'bytes=0-'+(probe.size-1)}});const bytes=Buffer.from(file.content);if(bytes.length!==probe.size||createHash('sha256').update(bytes).digest('hex')!==probe.sha256)throw Error('integrity');}
 });
}
