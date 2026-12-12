/** Plan620-A: read-only local evidence audit. No runtime, DB or provider imports. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const identity=v=>[v.tenant_id,v.workspace_id,v.product_id,v.id];
const unique=(values,label)=>assert.equal(new Set(values).size,values.length,label);
const lexical=(a,b)=>a.localeCompare(b);

export function auditContinuation(previous,writing,excerpt,checkpoint){
 const tender=writing.tender,project=tender.project,version=tender.version;
 assert([project.tenant_id,project.workspace_id,project.product_id,project.id,version.id].every(x=>typeof x==='string'&&x.length>0),'Missing Scope or target');
 assert.deepEqual(identity(previous.project),identity(project),'Different project or Scope');
 assert.deepEqual(identity(previous.version),identity(version),'Different version or Scope');
 assert.equal(version.project_id,project.id,'Version project');
 const binding=[project.tenant_id,project.workspace_id,project.product_id];
 for(const table of [tender.requirements,tender.citations,tender.nodes,tender.links,tender.issues,writing.chapters,writing.adoptions,writing.candidates,writing.reviews,writing.facts]){
  assert(Array.isArray(table),'Missing evidence collection');
  for(const row of table){
   assert.deepEqual([row.tenant_id,row.workspace_id,row.product_id],binding,'Cross Scope evidence');
   assert.equal(row.project_id,project.id,'Cross project evidence');
   assert.equal(row.compilation_version_id,version.id,'Cross version evidence');
  }
 }
 const sourceHashes=tender.sources.map(s=>s.sha256).sort(lexical);
 assert(sourceHashes.length&&sourceHashes.every(s=>/^[a-f0-9]{64}$/.test(s)),'Source hashes');
 assert.deepEqual(previous.sources.map(s=>s.sha256).sort(lexical),sourceHashes,'Changed original source');
 const requirements=new Set(tender.requirements.map(r=>r.id));
 unique(tender.requirements.map(r=>r.id),'Duplicate requirement revision');
 assert.deepEqual(previous.requirements.map(r=>r.id).sort(lexical),[...requirements].sort(lexical),'Changed requirement baseline');
 assert.deepEqual(previous.citations.map(r=>r.id).sort(lexical),tender.citations.map(r=>r.id).sort(lexical),'Changed citations');
 const nodes=new Set(tender.nodes.map(n=>n.id)),chapters=new Set(writing.chapters.map(c=>c.id));
 unique([...tender.nodes.map(n=>n.id)],'Duplicate outline node');
 const covered=new Set();
 for(const link of tender.links){assert(requirements.has(link.requirement_revision_id),'Dangling requirement link');assert(nodes.has(link.outline_node_id),'Dangling outline link');covered.add(link.requirement_revision_id);}
 const logicalRequirements=new Set(tender.requirements.map(r=>r.requirement_id));
 for(const citation of tender.citations)assert(logicalRequirements.has(citation.requirement_id),'Unknown citation requirement');
 const currentCitations=tender.citations.filter(c=>requirements.has(c.requirement_revision_id)).length;
 if(checkpoint){
  const revisions=new Map(checkpoint.rows['proposal.requirement_revisions'].map(r=>[r.id,r]));
  const sourceUnits=new Map(checkpoint.rows['proposal.source_units'].map(r=>[r.id,r]));
  const citations=new Map(checkpoint.rows['proposal.citations'].map(r=>[r.id,r]));
  for(const citation of tender.citations){
   const revision=revisions.get(citation.requirement_revision_id),unit=sourceUnits.get(citation.source_unit_id);
   assert(revision&&unit,'Missing historical requirement/source unit');
   assert.deepEqual(citations.get(citation.id),citation,'Checkpoint citation mismatch');
   assert.deepEqual([revision.tenant_id,revision.workspace_id,revision.product_id],binding,'Historical revision Scope');
   assert.deepEqual([unit.tenant_id,unit.workspace_id,unit.product_id],binding,'Source unit Scope');
   assert.equal(revision.project_id,project.id,'Historical revision project');
   assert.equal(revision.compilation_version_id,version.id,'Historical revision version');
   assert.equal(unit.project_id,project.id,'Source unit project');
   assert.equal(revision.requirement_id,citation.requirement_id,'Historical logical requirement');
   assert(unit.text_content.includes(citation.quote),'Citation differs from original unit');
   assert.equal(hash(citation.quote),citation.quote_hash,'Citation hash mismatch');
   assert.equal(hash(unit.text_content),unit.text_hash,'Source unit hash mismatch');
  }
 }
 const units=new Map(writing.allUnits.map(u=>[u.key,u]));unique(writing.allUnits.map(u=>u.key),'Duplicate writing unit');
 for(const unit of units.values()){
  assert(chapters.has(unit.chapterId)&&nodes.has(unit.outlineNodeId),'Dangling writing target');
  assert.equal(unit.basisRevisionId,version.current_basis_revision_id,'Stale unit basis');
  assert(/^[a-f0-9]{64}$/.test(unit.fingerprint),'Unit fingerprint');
  for(const requirement of unit.requirements)assert(requirements.has(requirement.id),'Unknown unit requirement');
 }
 const candidates=new Map(writing.candidates.map(c=>[c.id,c]));
 const adopted=new Set(),mismatched=new Set();
 for(const adoption of writing.adoptions){
  const unit=units.get(adoption.unit_key),candidate=candidates.get(adoption.candidate_id);
  assert(unit&&candidate,'Missing adopted unit/candidate');
  assert.equal(candidate.unit_key,unit.key,'Adoption unit mismatch');
  assert.equal(adoption.chapter_id,unit.chapterId,'Adoption chapter mismatch');
  assert.equal(candidate.input_fingerprint,adoption.input_fingerprint,'Adoption candidate fingerprint');
  const chapter=writing.chapters.find(c=>c.id===unit.chapterId);
  const matches=adoption.input_fingerprint===unit.fingerprint&&chapter.current_revision_id===adoption.chapter_revision_id;
  (matches?adopted:mismatched).add(unit.key);
 }
 for(const key of adopted)mismatched.delete(key);
 const categories=Object.fromEntries([...new Set(tender.requirements.map(r=>r.category))].sort(lexical).map(k=>[k,tender.requirements.filter(r=>r.category===k).length]));
 const factsAbsent=writing.facts.length===0,materialsAbsent=tender.materials.length===0,bidderAbsent=!tender.config.bidder?.trim();
 const evidenceCategories=new Set(['qualification','business','delivery','format']);
 const riskUnits=[...units.values()].filter(u=>u.requirements.some(r=>evidenceCategories.has(r.category))&&(factsAbsent||materialsAbsent||bidderAbsent));
 const noAdoption=[...units.keys()].filter(k=>!adopted.has(k)&&!mismatched.has(k));
 const decisionKinds=Object.fromEntries([...new Set(tender.issues.map(i=>i.resolution_kind??'none'))].sort(lexical).map(k=>[k,tender.issues.filter(i=>(i.resolution_kind??'none')===k).length]));
 assert.equal(excerpt.modelCalls,7,'Unexpected excerpt authorization receipt');
 assert.equal(excerpt.fullOriginalManuscript,false,'Excerpt cannot prove full original');
 const separate=!sourceHashes.includes(excerpt.sourceHash);
 return {
  schema:'jadera-ai-continuation-audit/1',status:'audit-complete',
  baseline:{sameScopeProjectVersion:true,sourceHashes,requirements:requirements.size,citations:tender.citations.length,currentRevisionCitations:currentCitations,historicalRevisionCitations:tender.citations.length-currentCitations,historicalRevisionVerification:checkpoint?'All citations checked against saved revisions/source units, exact quotes and hashes':'Retained logical requirement; exact historical revision not verified',outlineNodes:nodes.size,writingUnits:units.size,linkedRequirements:covered.size,unlinkedRequirements:[...requirements].filter(k=>!covered.has(k)).length,requirementsByCategory:categories,decisionsRecorded:tender.issues.filter(i=>i.decision_id).length,decisionsUnrecorded:tender.issues.filter(i=>!i.decision_id).length},
  continuity:{snapshotFingerprintMatches:adopted.size,snapshotFingerprintMismatch:mismatched.size,unitsWithoutAdoption:noAdoption.length,runtimeRevalidationRequired:true,acceptedPaidResultsNotResent:true,fullOriginalManuscriptReady:false,nominalMissingGenerationAndReviews:noAdoption.length*2+1,estimateIsAuthorization:false},
  evidenceRisk:{bidderAbsent,facts:writing.facts.length,materials:tender.materials.length,unitsRequiringEvidenceAudit:riskUnits.length,allOldNodesMarkedWritable:writing.handoff.preflight.every(p=>p.state==='writable'),notAClaimEveryUnitIsBlocked:true,decision:'Audit supplied facts, material references and commitments before automatic adoption; continue independent technical methods.'},
  excerpt:{status:excerpt.status,calls:excerpt.modelCalls,requirements:excerpt.requirements,citations:excerpt.citations,chapters:excerpt.chaptersPlanned,fullOriginalManuscript:false,separateSource:separate,notMergedWithFullBaseline:true},
  transport:{networkRequests:0,modelCalls:0,parseCalls:0,officeCalls:0},
  issueDispositions:{kinds:decisionKinds,allRecordsAreHumanSelections:false,deferredIssues:tender.issues.filter(i=>i.resolution_kind==='deferred').length,deferredIsNotResolved:true},
  units:[...units.values()].map(u=>({key:u.key,adoption:adopted.has(u.key)?'snapshot_matches_runtime_revalidation_required':mismatched.has(u.key)?'stale_or_superseded':'missing',requirements:u.requirements.length,evidenceAuditRequired:riskUnits.includes(u)})),
 };
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);assert.equal(args.length,10,'--tender FILE --writing FILE --excerpt FILE --checkpoint FILE --output FILE');
 assert.deepEqual(args.filter((_,i)=>i%2===0),['--tender','--writing','--excerpt','--checkpoint','--output']);
 const inputs=[args[1],args[3],args[5],args[7]].map(p=>path.resolve(p)),output=path.resolve(args[9]);
 assert(!inputs.includes(output),'Never overwrite an input checkpoint');
 const bytes=inputs.map(p=>fs.readFileSync(p)),report=auditContinuation(...bytes.map(b=>JSON.parse(b.toString('utf8'))));
 report.inputHashes=bytes.map(hash);
 for(let i=0;i<inputs.length;i++)assert.equal(hash(fs.readFileSync(inputs[i])),report.inputHashes[i],'Input changed during audit');
 fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
 console.log(JSON.stringify({status:report.status,requirements:report.baseline.requirements,units:report.baseline.writingUnits,matchingAdoptions:report.continuity.snapshotFingerprintMatches,missingAdoptions:report.continuity.unitsWithoutAdoption,evidenceAuditUnits:report.evidenceRisk.unitsRequiringEvidenceAudit,newPaidCalls:0}));
}
