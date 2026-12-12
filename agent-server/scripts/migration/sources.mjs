import {validateLegacyExport,sha} from './manifest.mjs';
const fail=code=>{throw Object.assign(Error(code),{code});};
const parse=s=>{try{return JSON.parse(s);}catch{return null;}};
/** Reconcile explicit legacy registries without choosing a default main file.
 * Business source verification is separate from preservation and identity. */
export function assessLegacySources(value){
 validateLegacyExport(value);const docs=[],issues=[];
 for(const c of value.containers)for(const row of c.rows.kv){if(!row.key.startsWith('product-document:'))continue;const key=parse(row.key.slice(17)),doc=parse(row.value);if(!Array.isArray(key)||key[0]!=='bidproposal')continue;const content=parse(doc?.markdown);if(content!==null)docs.push({namespace:c.namespace,container:c.container,id:key[1],content});}
 const projects=value.containers.filter(c=>c.container.startsWith('projects/')).map(c=>{
  const legacyId=c.container.slice(9),registries=docs.filter(d=>d.namespace===c.namespace&&d.id==='runtime_auth_sources_'+legacyId),problems=[];
  if(registries.length!==1)problems.push(registries.length?'SOURCE_REGISTRY_CONFLICT':'SOURCE_REGISTRY_MISSING');
  const registry=registries[0]?.content,entries=registry?.entries;
  if(registry&&(!Array.isArray(entries)||typeof registry.mainSourceId!=='string'||entries.filter(e=>e.id===registry.mainSourceId).length!==1))problems.push('MAIN_SOURCE_NOT_UNIQUE');
  const main=Array.isArray(entries)?entries.find(e=>e.id===registry.mainSourceId):undefined;
  for(const e of Array.isArray(entries)?entries:[]){const files=value.containers.filter(x=>x.namespace===c.namespace).flatMap(x=>x.rows.files.filter(f=>f.id===e.fileId));if(!files.length||files.some(f=>f.hash!==e.hash))problems.push('SOURCE_FILE_REFERENCE_INVALID');}
  const adoption=docs.filter(d=>d.namespace===c.namespace&&d.container===c.container&&d.id==='bid_source_adoption');
  if(adoption.length>1)problems.push('SOURCE_ADOPTION_CONFLICT');
  const adopted=adoption[0]?.content;
  if(adopted&&main&&(!Array.isArray(adopted.sourceIds)||!adopted.sourceIds.includes(main.id)))problems.push('ADOPTED_MAIN_DIFFERS_FROM_PROJECT');
  const config=docs.filter(d=>d.namespace===c.namespace&&d.id==='runtime_auth_proposal_'+legacyId);
  if(config.length!==1)problems.push(config.length?'PROJECT_CONFIGURATION_CONFLICT':'PROJECT_CONFIGURATION_MISSING');
  for(const code of new Set(problems))issues.push({legacyId,code,blocking:true});
  return {legacyId,sourceCount:Array.isArray(entries)?entries.length:0,explicitMainSourceId:main?.id??null,mainSha256:main?.hash??null,adoptionRecorded:adoption.length===1,configurationRecorded:config.length===1,status:problems.length?'quarantined':'source_reconciled',automaticDispatch:false};
 });
 const body={schema:'jadera-legacy-source-assessment/1',sourceFingerprint:value.sourceFingerprint,projects,issues,quarantined:projects.filter(p=>p.status==='quarantined').length,productionReady:false};return {...body,assessmentHash:sha(Buffer.from(JSON.stringify(body)))};
}
