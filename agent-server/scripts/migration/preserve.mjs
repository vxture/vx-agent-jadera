// Offline operator tool. The runtime has no dependency on the legacy reader.
import zlib from 'node:zlib';
import {assertPlanPin,assertExportPin,validateLegacyExport,migrationId,sha} from './manifest.mjs';
import {assertScope} from '../../dist/scope.js';
import {bytesContent} from '../../dist/objects/integrity.js';
const fail=code=>{throw Object.assign(Error(code),{code});};
/** Preserve exact private archive + original bytes using existing PG/FileService.
 * This is a resumable preservation stage, not canonical business activation.
 * All mappings and credentials are supplied by the trusted operator, never AI. */
export async function preserveMigration({value,plan,expectedPlanHash,scope,files,boundary}){
 validateLegacyExport(value);assertPlanPin(plan,expectedPlanHash);assertExportPin(value,plan);assertScope(scope,'file.write');assertScope(scope,'file.read');
 if(value.sourceFingerprint!==plan.sourceFingerprint||plan.automaticDispatch!==false||plan.productionReady!==false)fail('MIGRATION_PLAN_CHANGED');
 const mapping=plan.mappings.find(m=>m.scope.tenantId===scope.tenantId&&m.scope.workspaceId===scope.workspaceId&&m.scope.productId===scope.productId&&(m.scope.orgId??null)===(scope.orgId??null));
 if(!mapping||plan.mappings.length!==1||value.containers.some(c=>c.namespace!==mapping.namespace))fail('MIGRATION_SCOPE_MISMATCH');
 // Preserve the entire signed-off source, including encrypted historical recovery
 // files. No archive body is copied into PG, browser logs or an execution task.
 const archive=zlib.gzipSync(Buffer.from(JSON.stringify(value)),{level:6});
 const staged=[{kind:'archive',sha256:sha(archive),bytes:archive},...value.objects.map(o=>({kind:'original',sha256:o.sha256,bytes:Buffer.from(o.base64,'base64')}))];
 const preserved=[];
 for(const item of staged){
  const id=migrationId(scope,'preservation',plan.sourceFingerprint+'/'+item.kind+'/'+item.sha256);
  const state=await files.prepare(scope,{id,name:'migration-'+item.kind+'-'+item.sha256+'.'+(item.kind==='archive'?'json.gz':'bin'),mime:'application/octet-stream',sha256:item.sha256,size:item.bytes.length,purpose:'asset',origin:'internal'});
  if(state.status!=='confirmed'){await files.upload(scope,id,bytesContent(item.bytes));await boundary?.('uploaded',id);await files.confirm(scope,id);}
  const actual=await files.read(scope,id);if(actual.sha256!==item.sha256||actual.size!==item.bytes.length)fail('MIGRATION_TARGET_HASH');
  preserved.push({id,kind:item.kind,sha256:item.sha256,size:item.bytes.length});await boundary?.('confirmed',id);
 }
 return {schema:'jadera-preservation-receipt/1',sourceFingerprint:plan.sourceFingerprint,planHash:plan.planHash,scope:{tenantId:scope.tenantId,workspaceId:scope.workspaceId,productId:scope.productId,orgId:scope.orgId??null},preserved,canonicalMaterialized:false,automaticDispatch:false,productionReady:false};
}
export async function verifyPreservation({receipt,scope,files}){
 assertScope(scope,'file.read');if(!receipt||receipt.schema!=='jadera-preservation-receipt/1'||receipt.automaticDispatch!==false||receipt.productionReady!==false||!Array.isArray(receipt.preserved)||!receipt.preserved.length||['tenantId','workspaceId','productId'].some(k=>receipt.scope[k]!==scope[k])||(receipt.scope.orgId??null)!==(scope.orgId??null))fail('MIGRATION_SCOPE_MISMATCH');
 for(const object of receipt.preserved){if(object.id!==migrationId(scope,'preservation',receipt.sourceFingerprint+'/'+object.kind+'/'+object.sha256))fail('MIGRATION_RECEIPT_INVALID');const read=await files.read(scope,object.id);if(read.sha256!==object.sha256||read.size!==object.size)fail('MIGRATION_TARGET_HASH');}
 return {verified:true,objects:receipt.preserved.length,productionReady:false};
}
