// Technical readiness object only; run from the protected initialization job.
const {createHash}=require('node:crypto');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const status=error=>Number.isInteger(error?.status)&&error.status>=100&&error.status<=599?error.status:null;
const providerCode=error=>typeof error?.code==='string'&&/^[A-Za-z]\w{0,63}$/.test(error.code)?error.code:'UNCLASSIFIED';

async function probe(store,key,bytes){
 let stage='head';
 try{
  let missing=false;
  try{await store.head(key);}catch(error){
   if(status(error)!==404)throw error;
   missing=true;
  }
  if(missing){
   stage='put';
   try{await store.put(key,bytes,{headers:{'x-oss-forbid-overwrite':'true','x-oss-object-acl':'private'}});}
   catch(error){if(status(error)!==409)throw error;}
  }
  stage='get';const value=await store.get(key);
  if(!Buffer.isBuffer(value.content)||value.content.length!==bytes.length||digest(value.content)!==digest(bytes)){
   return {objectReady:false,stage:'integrity',http:null,providerCode:'CONTENT_MISMATCH'};
  }
  return {objectReady:true,stage:'verified',bytes:bytes.length,sha256:digest(bytes)};
 }catch(error){return {objectReady:false,stage,http:status(error),providerCode:providerCode(error)};}
}

function binding(env,planHash){
 if(!/^[a-f0-9]{64}$/.test(planHash))throw new Error('INVALID_PLAN');
 const config=JSON.parse(env.JADERA_CLOUD_OBJECT_CONFIG),record=JSON.parse(env.JADERA_CLOUD_READINESS_OBJECT);
 const product='0b08ade1-a81b-4a82-b70f-99ca90df077f',technical='00000000-0000-4000-a000-000000000777';
 const prefix='stable/files/candidate-'+planHash.slice(0,24)+'/',key=prefix+[technical,technical,product,technical,'original'].join('/');
 const bytes=Buffer.from('Jadera isolated candidate readiness '+planHash);
 if(config.bucket!=='agent-jadera-stable'||config.region!=='oss-cn-beijing'||config.prefix!==prefix||record.key!==key||record.size!==bytes.length||record.sha256!==digest(bytes)||!config.credentials?.accessKeyId||!config.credentials?.accessKeySecret)throw new Error('INVALID_BINDING');
 return {config,key,bytes};
}

module.exports={probe,binding};
if(!module.parent){
 void (async()=>{
  try{
   const {config,key,bytes}=binding(process.env,process.argv[2]);
   const req=require('node:module').createRequire('/app/portals/cloud/server.js'),OSS=req('ali-oss');
   const client=new OSS({region:config.region,bucket:config.bucket,secure:true,authorizationV4:true,timeout:15000,retryMax:0,...config.credentials});
   const result=await probe(client,key,bytes);console.log(JSON.stringify(result));if(!result.objectReady)process.exitCode=1;
  }catch{console.log(JSON.stringify({objectReady:false,stage:'configuration',http:null,providerCode:'PROBE_CONFIGURATION_UNCONFIRMED'}));process.exitCode=1;}
 })();
}
