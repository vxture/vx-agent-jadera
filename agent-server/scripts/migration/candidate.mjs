import {createHash} from 'node:crypto';
import {authorizeScope} from '../../dist/scope.js';
import {createFileService} from '../../dist/files/service.js';
import {createProposalService} from '../../dist/proposals/service.js';
import {createMigrationHistory} from '../../dist/migration/service.js';
import {planMigration,validateLegacyExport} from './manifest.mjs';
import {canonicalPlan,materializeCanonical} from './canonical.mjs';
import {preserveMigration,verifyPreservation} from './preserve.mjs';
import {planProvisioning,importProvisioning,provisioningTarget,provisioningDigest} from './provisioning.mjs';

export const candidateImportDigest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sha=b=>createHash('sha256').update(b).digest('hex'),fail=code=>{throw Object.assign(new Error(code),{code});};
const actions=Object.freeze(['migration.write','project.read','file.read','file.write']);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hex=/^[a-f0-9]{64}$/;
function pin(plan,expected){const {planHash,...body}=plan??{};if(!hex.test(expected)||planHash!==expected||candidateImportDigest(body)!==expected)fail('CANDIDATE_IMPORT_PLAN_CHANGED');}

/** The exact reviewed operator plan is the authority for this offline action.
 * It cannot authenticate users or be selected by a product HTTP request. */
export function candidateImportPlan({source,c3,mapping,actors,scopeProof,productProof,runtimeRevision,image}){
 validateLegacyExport(source);
 if(!/^[a-f0-9]{40}$/.test(runtimeRevision)||!/^ghcr\.io\/vxture\/jadera-app@sha256:[a-f0-9]{64}$/.test(image)||!Array.isArray(actors)||!actors.length||actors.some(v=>typeof v!=='string'||!/^usr_[a-f0-9-]{36}$/.test(v)))fail('CANDIDATE_IMPORT_BINDING_INVALID');
 if(sha(scopeProof)!==mapping?.authority?.scopeReceiptHash||sha(productProof)!==mapping?.authority?.productReceiptHash)fail('CANDIDATE_IMPORT_AUTHORITY_CHANGED');
 let proof,product;try{proof=JSON.parse(Buffer.from(scopeProof).toString('utf8'));product=JSON.parse(Buffer.from(productProof).toString('utf8'));}catch{fail('CANDIDATE_IMPORT_AUTHORITY_CHANGED');}
 const productBound=Array.isArray(product.sessions)&&product.sessions.some(s=>s.product_id===mapping.scope.productId&&s.workspace_id===mapping.scope.workspaceId&&s.product_code===proof.productCode&&Array.isArray(s.trusted_origins)&&s.trusted_origins.includes('https://jadera.ruyin.work'));
 if(proof.signatureVerified!==true||!['tenantId','workspaceId'].every(k=>uuid.test(mapping.scope[k])&&proof[k]===mapping.scope[k])||!uuid.test(mapping.scope.productId)||proof.productId!==null&&proof.productId!==mapping.scope.productId||!productBound||(proof.orgId??null)!==(mapping.scope.orgId??null))fail('CANDIDATE_IMPORT_SCOPE_MISMATCH');
 const sourcePlan=planMigration(source,[mapping]),canonical=canonicalPlan(source,sourcePlan,{actors});
 if(sourcePlan.issues.some(i=>i.blocking)||!canonical.projects.some(p=>p.setup))fail('CANDIDATE_IMPORT_SOURCE_UNRESOLVED');
 const active=c3?.rows?.app_instance?.filter(r=>r.status==='provisioned');
 if(active?.length!==1||active[0].workspace_id!==mapping.scope.workspaceId||active[0].tenant_id!==null&&active[0].tenant_id!==mapping.scope.tenantId)fail('CANDIDATE_IMPORT_SCOPE_MISMATCH');
 if(!Array.isArray(c3.rows.provision_seq)||c3.rows.provision_seq.some(r=>typeof r.last_seq==='number'&&!Number.isSafeInteger(r.last_seq)))fail('CANDIDATE_IMPORT_INPUT_CHANGED');
 const provisioning=planProvisioning(c3,{productId:mapping.scope.productId,sourceProductCode:'bidproposal',targetProductCode:'jadera',authorityHash:candidateImportDigest({authority:mapping.authority,source:provisioningDigest(c3)}),workspaces:c3.rows.app_instance.map(r=>({workspaceId:r.workspace_id,tenantId:r.tenant_id}))});
 const body={schema:'jadera-candidate-import-plan/1',sourceFingerprint:source.sourceFingerprint,sourceHash:candidateImportDigest(source),c3SourceHash:provisioningDigest(c3),scope:mapping.scope,mapping,actors:[...actors],runtimeRevision,image,sourcePlanHash:sourcePlan.planHash,canonicalPlanHash:canonical.planHash,provisioningPlanHash:provisioning.planHash,automaticDispatch:false,publicRouteChanged:false,finalFencedSnapshot:false};
 return {...body,planHash:candidateImportDigest(body)};
}

export async function importCandidate({plan,expectedPlanHash,source,c3,scopeProof,productProof,persistence,objects,admin,expectedTarget,boundary}){
 pin(plan,expectedPlanHash);
 const actual=candidateImportPlan({source,c3,mapping:plan.mapping,actors:plan.actors,scopeProof,productProof,runtimeRevision:plan.runtimeRevision,image:plan.image});
 if(actual.planHash!==plan.planHash)fail('CANDIDATE_IMPORT_INPUT_CHANGED');
 const target=await provisioningTarget(admin);if(JSON.stringify(target)!==JSON.stringify(expectedTarget)||target.database!=='vxturebiz_jadera_prod')fail('CANDIDATE_IMPORT_TARGET_CHANGED');
 const unsafe=(await admin.query('SELECT (SELECT count(*)::int FROM execution.runs) runs,(SELECT count(*)::int FROM proposal.projects WHERE (tenant_id,workspace_id,product_id)<>($1::uuid,$2::uuid,$3::uuid)) foreign_projects',[plan.scope.tenantId,plan.scope.workspaceId,plan.scope.productId])).rows[0];
 if(unsafe.runs!==0||unsafe.foreign_projects!==0)fail('CANDIDATE_IMPORT_TARGET_NOT_ISOLATED');
 const sourcePlan=planMigration(source,[plan.mapping]),canonical=canonicalPlan(source,sourcePlan,{actors:plan.actors});
 const provisioning=planProvisioning(c3,{productId:plan.scope.productId,sourceProductCode:'bidproposal',targetProductCode:'jadera',authorityHash:candidateImportDigest({authority:plan.mapping.authority,source:provisioningDigest(c3)}),workspaces:c3.rows.app_instance.map(r=>({workspaceId:r.workspace_id,tenantId:r.tenant_id}))});
 const scope=await authorizeScope({configured:true,async authenticate(credential){
  if(credential.value!==plan.planHash){fail('CANDIDATE_IMPORT_AUTHORITY_CHANGED');}
  return {...plan.scope,actor:{kind:'service',id:'jadera_migration_operator'},mode:'service',allowedActions:actions,authzRevision:1,expiresAtMs:Date.now()+3600000};
 }},{value:expectedPlanHash},{workspaceId:plan.scope.workspaceId,productId:plan.scope.productId,action:'migration.write'});
 const files=createFileService(persistence,objects);
 const preservation=await preserveMigration({value:source,plan:sourcePlan,expectedPlanHash:plan.sourcePlanHash,scope,files,boundary});
 await verifyPreservation({receipt:preservation,scope,files});
 const c3Receipt=await importProvisioning({client:admin,source:c3,plan:provisioning,expectedPlanHash:plan.provisioningPlanHash,expectedTarget});
 const options={value:source,sourcePlan,plan:canonical,expectedPlanHash:plan.canonicalPlanHash,scope,persistence,files,archiveFileId:preservation.preserved[0].id,boundary};
 const receipt=await materializeCanonical(options);if(candidateImportDigest(await materializeCanonical(options))!==candidateImportDigest(receipt))fail('CANDIDATE_IMPORT_REPLAY_CHANGED');
 const projects=await createProposalService(persistence,files,async()=>[]).list(scope);
 if(projects.length!==receipt.canonicalProjects)fail('CANDIDATE_IMPORT_PROJECTS_CHANGED');
 const history=createMigrationHistory(persistence,files);let fileReferences=0;
 for(let offset=0;;offset+=100){
  const page=await history.list(scope,{limit:100,offset});
  for(const item of page.filter(r=>r.category==='file')){
   const file=await history.file(scope,item.id,item.file_version_id),original=source.containers.find(c=>c.container===item.container_key)?.rows.files.find(f=>'files:'+f.id===item.source_key);
   if(!original||file.sha256!==original.hash||file.size!==original.bytes){fail('CANDIDATE_IMPORT_REFERENCE_CHANGED');}
   fileReferences++;
  }
  if(page.length<100){break;}
 }
 if(fileReferences!==source.containers.reduce((n,c)=>n+c.rows.files.length,0))fail('CANDIDATE_IMPORT_REFERENCE_CHANGED');
 if((await admin.query('SELECT count(*)::int n FROM execution.runs')).rows[0].n!==0)fail('CANDIDATE_IMPORT_EXECUTION_CREATED');
 return {schema:'jadera-candidate-import-receipt/1',planHash:plan.planHash,sourceFingerprint:plan.sourceFingerprint,canonical:receipt,provisioning:c3Receipt,preservedObjects:preservation.preserved.length,verifiedFileReferences:fileReferences,automaticDispatch:false,publicRouteChanged:false,finalFencedSnapshot:false,normalUserVerified:false};
}
