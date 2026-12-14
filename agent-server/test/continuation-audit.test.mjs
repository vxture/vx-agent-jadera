import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {auditContinuation} from '../scripts/audit-markdown-continuation.mjs';

function fixture(){
 const row={tenant_id:'tenant',workspace_id:'workspace',product_id:'product',project_id:'project',compilation_version_id:'version'};
 const tender={project:{...row,id:'project'},version:{...row,id:'version',current_basis_revision_id:'basis'},sources:[{sha256:'a'.repeat(64)}],config:{bidder:''},materials:[],requirements:[{...row,id:'requirement',requirement_id:'logical',category:'qualification'}],citations:[{...row,id:'citation',requirement_id:'logical',requirement_revision_id:'requirement'}],nodes:[{...row,id:'node'}],links:[{...row,requirement_revision_id:'requirement',outline_node_id:'node'}],issues:[]};
 const unit={key:'unit',chapterId:'chapter',outlineNodeId:'node',basisRevisionId:'basis',fingerprint:'b'.repeat(64),requirements:[{id:'requirement',category:'qualification'}]};
 const writing={tender,allUnits:[unit],chapters:[{...row,id:'chapter',current_revision_id:'revision'}],candidates:[{...row,id:'candidate',unit_key:'unit',input_fingerprint:unit.fingerprint}],adoptions:[{...row,candidate_id:'candidate',unit_key:'unit',chapter_id:'chapter',chapter_revision_id:'revision',input_fingerprint:unit.fingerprint}],reviews:[],facts:[],handoff:{preflight:[{state:'writable'}]}};
 return [structuredClone(tender),writing,{status:'passed',modelCalls:7,fullOriginalManuscript:false,sourceHash:'c'.repeat(64),requirements:4,citations:4,chaptersPlanned:1}];
}
test('continuation audit never merges excerpt success or writable into full factual completion',()=>{
 const args=fixture(),before=JSON.stringify(args),r=auditContinuation(...args);
 assert.equal(r.continuity.snapshotFingerprintMatches,1);assert.equal(r.continuity.fullOriginalManuscriptReady,false);
 assert.equal(r.evidenceRisk.unitsRequiringEvidenceAudit,1);assert.equal(r.evidenceRisk.notAClaimEveryUnitIsBlocked,true);
 assert.equal(r.excerpt.separateSource,true);assert.equal(r.transport.modelCalls,0);assert.equal(JSON.stringify(args),before);
 assert(!JSON.stringify(r).includes('candidate_id'));assert(!JSON.stringify(r).includes('tenant_id'));
});
test('continuation audit refuses Scope/project/source and dangling references before counting',()=>{
 for(const mutate of [a=>delete a[1].tender.project.workspace_id,a=>a[1].adoptions[0].tenant_id='other',a=>a[1].chapters[0].project_id='other',a=>a[0].sources[0].sha256='d'.repeat(64),a=>a[1].tender.links[0].requirement_revision_id='absent',a=>a[1].allUnits[0].basisRevisionId='old']){
  const args=fixture();mutate(args);assert.throws(()=>auditContinuation(...args),{code:'ERR_ASSERTION'});
 }
});
test('stale or superseded paid adoption stays distinct from a missing adoption',()=>{
 const args=fixture();args[1].allUnits[0].fingerprint='e'.repeat(64);
 const r=auditContinuation(...args);assert.equal(r.continuity.snapshotFingerprintMatches,0);assert.equal(r.continuity.snapshotFingerprintMismatch,1);
 assert.equal(r.continuity.unitsWithoutAdoption,0);assert.equal(r.continuity.runtimeRevalidationRequired,true);
 args[1].adoptions=[];const missing=auditContinuation(...args);assert.equal(missing.continuity.unitsWithoutAdoption,1);
 assert.equal(missing.continuity.estimateIsAuthorization,false);
});
test('historical citations are retained separately and never inflate current evidence count',()=>{
 const args=fixture();args[1].tender.citations[0].requirement_revision_id='historical';
 const r=auditContinuation(...args);assert.equal(r.baseline.currentRevisionCitations,0);assert.equal(r.baseline.historicalRevisionCitations,1);
 args[1].tender.citations[0].requirement_id='unknown';assert.throws(()=>auditContinuation(...args),{code:'ERR_ASSERTION'});
});
test('checkpoint verification detects altered original quotes and historical Scope',()=>{
 const args=fixture(),t=args[1].tender,sha=s=>createHash('sha256').update(s).digest('hex');
 Object.assign(t.citations[0],{source_unit_id:'source',quote:'original',quote_hash:sha('original')});
 const unit={...t.requirements[0],id:'source',text_content:'original source',text_hash:sha('original source')};
 const checkpoint={rows:{'proposal.requirement_revisions':structuredClone(t.requirements),'proposal.source_units':[unit],'proposal.citations':structuredClone(t.citations)}};
 assert.match(auditContinuation(...args,checkpoint).baseline.historicalRevisionVerification,/All citations checked/);
 unit.text_content='altered';assert.throws(()=>auditContinuation(...args,checkpoint),{code:'ERR_ASSERTION'});
 unit.text_content='original source';unit.workspace_id='other';assert.throws(()=>auditContinuation(...args,checkpoint),{code:'ERR_ASSERTION'});
});
test('deferred and source warning dispositions do not become confirmed human choices',()=>{
 const args=fixture(),row=args[1].tender.requirements[0];
 args[1].tender.issues=[{...row,id:'issue',decision_id:'decision',resolution_kind:'deferred'}];
 const r=auditContinuation(...args);assert.equal(r.baseline.decisionsRecorded,1);
 assert.equal(r.issueDispositions.deferredIssues,1);assert.equal(r.issueDispositions.deferredIsNotResolved,true);
 assert.equal(r.issueDispositions.allRecordsAreHumanSelections,false);
});
