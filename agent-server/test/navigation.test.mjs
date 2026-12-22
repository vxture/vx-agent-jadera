import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationFacts} from '../dist/content/navigation.js';
const start=new Date('2026-12-22T01:00:00Z'),end=new Date('2026-12-22T01:01:00Z');
const step=(kind,status='succeeded',run_id='t')=>({run_id,kind,status,started_at:start,completed_at:status==='succeeded'?end:null});
test('Navigation uses real phase completion, not merely available content',()=>{
 const facts=navigationFacts({analysis:{state:'available'}},[step('tender_read'),step('tender_extract','needs_input')],{tender:'t'});
 assert.equal(facts.analysis.status,'blocked');assert.equal(facts.analysis.completedAt,null);
 assert.equal(facts.analysis.startedAt,start.toISOString());assert.equal(facts.requirements.startedAt,null);
 assert.equal(facts.layout.status,'not_required');assert.equal(facts.layout.completedAt,null);
});
test('Completed and historical/stale phases retain truthful timestamps',()=>{
 const facts=navigationFacts({analysis:{state:'stale'}},[step('tender_read'),step('tender_extract'),step('tender_confirm')],{tender:'t'});
 assert.equal(facts.analysis.status,'stale');assert.equal(facts.analysis.completedAt,end.toISOString());
 assert.equal(facts.requirements.status,'complete');assert.equal(facts.requirements.completedAt,end.toISOString());
});
test('Paused parent and incomplete timestamp records do not become completed work',()=>{
 const facts=navigationFacts({},[step('tender_read'),step('tender_extract','running'),{...step('tender_confirm'),completed_at:null}],{tender:'t',parentState:'paused'});
 assert.equal(facts.analysis.status,'paused');assert.equal(facts.analysis.completedAt,null);
 assert.equal(facts.requirements.completedAt,null);
});
test('Only the selected current run supplies each business phase',()=>{
 const facts=navigationFacts({},[step('tender_read','succeeded','old'),step('tender_extract','succeeded','old'),step('write','failed','w')],{tender:'new',writing:'w'});
 assert.equal(facts.analysis.status,'pending');assert.equal(facts.analysis.startedAt,null);assert.equal(facts.writing.status,'failed');
});
