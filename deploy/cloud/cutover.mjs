// Offline release assessment. It deliberately executes no docker/SQL/route command.
import fs from 'node:fs';import {createHash} from 'node:crypto';import {pathToFileURL,fileURLToPath} from 'node:url';
const hash=/^[a-f0-9]{64}$/,revision=/^[a-f0-9]{40}$/,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const scopeKeys=['tenantId','workspaceId','productId'];
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Input is an operator-owned collection of fresh probe/CI receipts, not model
 * claims. A passed assessment still requires the existing production reviewer. */
export function assessCutover(v,now=Date.now()){
 const failures=[],need=(ok,code)=>{if(!ok)failures.push(code);},source=v?.source??{},target=v?.candidate??{},backup=v?.backup??{},migration=v?.migration??{},identity=v?.identity??{},caps=v?.capabilities??{},writer=v?.writer??{};
 need(v?.schema==='jadera-cutover-evidence/1','EVIDENCE_SCHEMA');
 need(revision.test(source.revision)&&hash.test(source.fingerprint)&&/^sha256:[a-f0-9]{64}$/.test(source.imageId??''),'SOURCE_NOT_PINNED');
 need(revision.test(target.revision)&&target.imageRevision===target.revision&&/^ghcr\.io\/vxture\/jadera-app@sha256:[a-f0-9]{64}$/.test(target.image??'')&&target.independentClosure===true&&target.nonRoot===true&&target.readiness==='ready'&&hash.test(target.configHash),'CANDIDATE_NOT_VERIFIED');
 need(v?.checks?.revision===target.revision&&['quality-gate','build','test-coverage','audit','gitleaks','independent-cloud-image'].every(k=>v.checks.results?.[k]==='success'),'EXACT_CHECKS_MISSING');
 need(scopeKeys.every(k=>uuid.test(identity.scope?.[k]??'')&&migration.scope?.[k]===identity.scope[k])&&(identity.scope?.orgId===null||uuid.test(identity.scope?.orgId??''))&&migration.scope?.orgId===identity.scope?.orgId,'SCOPE_BINDING_MISSING');
 need(identity.productCode==='jadera'&&identity.productDirectoryVerified===true&&hash.test(identity.scopeReceiptHash)&&hash.test(identity.productReceiptHash),'TRUSTED_IDENTITY_MISSING');
 need(identity.clientId==='jadera'&&identity.retiredActiveIdentifiers===0&&hash.test(identity.activeInventoryHash),'RETIRED_IDENTITY_REMAINS');
 need(backup.decryptionAndHashesVerified===true&&backup.sourceFingerprint===source.fingerprint&&hash.test(backup.archiveSha256)&&backup.independentCopyVerified===true,'RESTORE_NOT_VERIFIED');
 need(migration.sourceFingerprint===source.fingerprint&&migration.canonicalMaterialized===true&&migration.allReferencesVerified===true&&migration.unresolved===0&&migration.automaticDispatch===false&&hash.test(migration.planHash),'MIGRATION_NOT_RECONCILED');
 const officeReady=caps.office?.view===true&&caps.office?.edit===true&&caps.office?.save===true&&caps.office?.transport==='push'&&caps.office?.resume===true&&caps.office?.signedFinalSave===true&&caps.office?.revision===target.revision;
 const conversionReady=caps.conversion?.formal===true&&caps.conversion?.watermark===false&&caps.conversion?.licensed===true&&caps.conversion?.revision===target.revision&&['docxSha256','pdfSha256'].every(k=>hash.test(caps.conversion[k]));
 // Missing profile retains the original full-delivery gate. Only this explicit
 // owner-authorized scope can defer Office/formal output; unknown input fails.
 const profile=v?.releaseScope,markdown=profile?.mode==='markdown-mvp';
 const scopeValid=profile===undefined||profile?.mode==='formal'||markdown&&profile.policyRevision==='2026-12-15-markdown-mvp'&&profile.formalOutputsEnabled===false;
 need(scopeValid&&(!profile||Object.keys(profile).every(k=>(markdown?['mode','policyRevision','formalOutputsEnabled']:['mode']).includes(k))),'RELEASE_SCOPE_INVALID');
 if(markdown){
  const md=caps.markdown;
  need(md?.revision===target.revision&&md?.normalUserVerified===true&&md?.businessWorkflowVerified===true&&md?.downloadVerified===true&&Number.isSafeInteger(md?.size)&&md.size>0&&hash.test(md?.storedSha256??'')&&md.downloadSha256===md.storedSha256&&hash.test(md?.acceptanceReceiptHash??'')&&scopeKeys.every(k=>md?.scope?.[k]===identity.scope?.[k])&&md?.scope?.orgId===identity.scope?.orgId,'MARKDOWN_DELIVERY_NOT_ATTESTED');
 }else{
  need(officeReady,'OFFICE_NOT_ATTESTED');need(conversionReady,'FORMAL_DELIVERY_NOT_ATTESTED');
 }
 need(writer.oldWritesStopped===true&&writer.newWritesStopped===true&&writer.inFlight===0&&writer.unknownCalls===0&&writer.sourceFingerprint===source.fingerprint&&Number.isFinite(Date.parse(writer.checkedAt))&&now-Date.parse(writer.checkedAt)>=0&&now-Date.parse(writer.checkedAt)<=120000,'UNIQUE_WRITER_NOT_FENCED');
 const pendingCapabilities=[...(!officeReady?['OFFICE_NOT_ATTESTED']:[]),...(!conversionReady?['FORMAL_DELIVERY_NOT_ATTESTED']:[])];
 const body={schema:'jadera-cutover-assessment/1',ready:failures.length===0,failures,releaseProfile:markdown?'markdown-mvp':'formal',formalDeliveryReady:officeReady&&conversionReady,pendingCapabilities,sourceRevision:source.revision??null,candidateRevision:target.revision??null,evidenceHash:sha(v),reviewerRequired:true,automaticDispatch:false,actions:failures.length?[]:['verify-production-reviewer','recheck-frozen-source-and-target','apply-reviewed-db-init-and-import-receipt','select-candidate-route-while-writes-stopped','verify-normal-user-identity-and-scope','enable-only-candidate-writer','run-online-acceptance-and-record-delta-baseline']};return {...body,assessmentHash:sha(body)};
}
export function assessRollback({candidateStopped,oldStopped,newWrites,deltaVerified,deltaSha256,routeRevision,expectedRevision,rollbackIdentityVerified}){
 const failures=[];if(candidateStopped!==true||oldStopped!==true)failures.push('WRITERS_NOT_FENCED');if(routeRevision!==expectedRevision||!revision.test(expectedRevision??''))failures.push('ROUTE_CHANGED');if(!Number.isSafeInteger(newWrites)||newWrites<0)failures.push('DELTA_UNKNOWN');if(newWrites>0&&(deltaVerified!==true||!hash.test(deltaSha256??'')))failures.push('NEW_WRITES_NOT_PRESERVED');
 if(newWrites===0&&rollbackIdentityVerified!==true)failures.push('ROLLBACK_IDENTITY_UNVERIFIED');
 return {ready:failures.length===0,failures,restoreOverNewData:false,mode:newWrites===0?'restore-previous-route':'preserve-delta-and-reconcile-before-old-writer',enableOldWriter:failures.length===0&&newWrites===0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{if(process.argv.length!==3||process.argv[2]!=='--check')throw new Error('Use --check with the operator-owned out/cloud-release/active.json');const input=fileURLToPath(new URL('../../out/cloud-release/active.json',import.meta.url));const stat=fs.lstatSync(input);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>65536)throw new Error('EVIDENCE_FILE_INVALID');const result=assessCutover(JSON.parse(fs.readFileSync(input,'utf8')));console.log(JSON.stringify(result,null,2));process.exitCode=result.ready?0:2;}catch{console.error('CUTOVER_EVIDENCE_INVALID');process.exitCode=1;}}
