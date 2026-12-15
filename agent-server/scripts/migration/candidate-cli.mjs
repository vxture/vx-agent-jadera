// Reviewer-gated operator entry. It is never copied into the cloud runtime.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import pg from 'pg';
import OSS from 'ali-oss';
import {createPostgresPersistence} from '../../dist/persistence/postgres.js';
import {createOssStore} from '../../dist/objects/oss.js';
import {loadLegacyExport} from './manifest.mjs';
import {importCandidate} from './candidate.mjs';
import {provisioningTarget} from './provisioning.mjs';

let persistence,admin;
try{
 const expected=process.argv[2];if(process.argv.length!==3||!/^[a-f0-9]{64}$/.test(expected))throw new Error('CANDIDATE_IMPORT_PLAN_REQUIRED');
 const input='/input/',plan=JSON.parse(fs.readFileSync(input+'plan.json')),source=loadLegacyExport(input+'source.json.gz'),c3=JSON.parse(fs.readFileSync(input+'c3.json'));
 const service=new URL(process.env.JADERA_CLOUD_DATABASE_URL??'');
 if(service.protocol!=='postgresql:'&&service.protocol!=='postgres:'||service.hostname!=='jadera-candidate-db'||service.port!=='5432'||service.username!=='jadera_svc'||service.pathname!=='/vxturebiz_jadera_prod'||service.search||!service.password||!process.env.POSTGRES_PASSWORD)throw new Error('CANDIDATE_IMPORT_CONFIGURATION_INVALID');
 const adminUrl=new URL(service);adminUrl.username='postgres';adminUrl.password=process.env.POSTGRES_PASSWORD;
 persistence=createPostgresPersistence({connectionString:service.href});admin=new pg.Client({connectionString:adminUrl.href});await admin.connect();
 const result=await importCandidate({plan,expectedPlanHash:expected,source,c3,scopeProof:fs.readFileSync(input+'scope-proof.json'),productProof:fs.readFileSync(input+'product-proof.json'),persistence,objects:createOssStore(JSON.parse(process.env.JADERA_CLOUD_OBJECT_CONFIG??''),OSS),admin,expectedTarget:await provisioningTarget(admin)});
 const receipt={...result,runtimeRevision:plan.runtimeRevision,image:plan.image};
 console.log(JSON.stringify({...receipt,receiptHash:createHash('sha256').update(JSON.stringify(receipt)).digest('hex')}));
}catch(error){const code=error&&typeof error==='object'&&typeof error.code==='string'&&/^(?:CANDIDATE_IMPORT|MIGRATION|PROVISIONING)_[A-Z_]{1,64}$/.test(error.code)?error.code:'CANDIDATE_IMPORT_UNCONFIRMED';console.log(JSON.stringify({imported:false,code,publicRouteChanged:false,automaticDispatch:false}));process.exitCode=1;}
finally{await admin?.end().catch(()=>{});await persistence?.close().catch(()=>{});}
