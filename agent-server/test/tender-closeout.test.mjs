import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {repositoryRoot,readModel} from '../scripts/data-model.mjs';
import {automaticCandidates,hardConstraints,omittedConstraints,rootIdentity,validateRelation} from '../dist/tender/semantics.js';
import {qualityPlan,coverageQuality,pageFeasibility,validateLineage} from '../dist/tender/plan-quality.js';
import {reconcilePlanningBudget,sourceReadability,extraction,textHash} from '../dist/tender/rules.js';
const a={id:'a',text:'供应商必须提交2份资格附件，第一标包，响应函。',category:'qualification',scope:{lot:'1'},citations:[{unitId:'u1',hash:'a'.repeat(64),quote:'原句'}]},b={...a,id:'b',citations:[{unitId:'u2',hash:'b'.repeat(64),quote:'另一位置'}]};
const relation=(from='a',to='b',kind='equivalent')=>({from,to,kind,reason:'各自证据和原义务均保留'});
const n=(key='n',refs=['a'],extra={})=>({key,parent:null,title:'资格证明',role:'content',minPages:1,pages:2,purpose:'提供可核实的资格证明材料',requirements:refs,responses:refs.map(requirementId=>({requirementId,kind:'proof',detail:'按附件清单提供盖章证明材料'})),gaps:[],...extra});
test('RC01/02 frozen 0004-0010 and previous65-table model survive additive0011',()=>{
 const frozen=JSON.parse(fs.readFileSync(path.join(repositoryRoot,'docs/30-design/assets/r33-closeout-frozen-baseline-2026-12-09.json'),'utf8'));
 for(const f of frozen.files){const bytes=fs.readFileSync(path.join(repositoryRoot,f.path),'utf8').replaceAll('\r\n','\n');assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256,f.path);}
 const old=readModel(path.join(repositoryRoot,'docs/30-design/assets/r33-physical-model-2026-12-09.json')),current=readModel(path.join(repositoryRoot,'docs/30-design/assets/migration-physical-model-2026-12-13.json')),priorPrefix=structuredClone(current.tables.slice(0,65));
 const entry=priorPrefix.find(t=>t.schema==='document'&&t.name==='delivery_entries'),format=entry.checks.find(c=>c.name==='state');assert.equal(format.expression,"format IN ('md','docx','pdf')");format.expression="format IN ('docx','pdf')";
 const runs=priorPrefix.find(t=>t.schema==='execution'&&t.name==='runs');runs.columns=runs.columns.filter(c=>c.name!=='content_parent_run_id');runs.foreignKeys.pop();runs.indexes.pop();
 assert.deepEqual(priorPrefix,old.tables);assert.equal(current.tables.length,79);
});
test('RC03 exact duplicate grouping retains independent revisions and all citations; near synonym stays separate',()=>{
 assert.equal(automaticCandidates([a,b],'basis').length,1);assert.equal(a.citations.length+b.citations.length,2);
 const near={...b,text:'供应商应提交两份资格材料'};assert.equal(automaticCandidates([a,near],'basis').length,0);assert.throws(()=>validateRelation(relation(),[a,near],'basis'));assert.equal(validateRelation(relation('a','b','related'),[a,near],'basis').kind,'related');
});
test('RC04 numeric units negation actor conditions lot response location block careless equivalence',()=>{
 for(const changed of ['2份','第一标包','供应商','必须','响应函']){const other={...b,text:b.text.replace(changed,changed==='2份'?'3份':changed==='第一标包'?'第二标包':changed==='供应商'?'采购人':changed==='必须'?'不得':'报价表')};assert.throws(()=>validateRelation(relation(),[a,other],'basis'),changed);}
 for(const text of [b.text+'如果中标',b.text+'金额不超过20万元',b.text+'不得转包'])assert.throws(()=>validateRelation(relation(),[a,{...b,text}],'basis'));
 assert.throws(()=>validateRelation(relation(),[a,{...b,scope:{lot:'2'}}],'basis'));
});
test('RC05/06 root identity binds basis revisions conditions and exact quotes, never title/time/order',()=>{
 const x=rootIdentity('basis',[a,b],{option:'only1'});assert.equal(rootIdentity('basis',[b,a],{option:'only1'}),x);
 for(const v of [rootIdentity('other',[a,b],{option:'only1'}),rootIdentity('basis',[a,{...b,id:'new'}],{option:'only1'}),rootIdentity('basis',[a,b],{option:'all'})])assert.notEqual(v,x);
 assert.equal(validateRelation(relation('a','b','conflict'),[a,b],'basis').kind,'conflict');
});
test('RC07 incomplete formulas amount date duration counts and qualification attachments remain visible',()=>{
 const source='供应商必须提交3份资格附件。金额不超过20万元。2026年12月9日交付，实施30天。评分：价格≤50万元得30分；价格>50万元得20分。';
 const missing=omittedConstraints('提交资格证明',[source]);for(const token of ['3份','20万元','30天','50万元'])assert(missing.includes(token),token);assert(hardConstraints(source).includes('不超过'));
 assert.equal(omittedConstraints(source,[source]).length,0);assert(omittedConstraints('金额150万元',['金额50万元']).includes('50万元'));
});
test('RC11/13 exact split/merge lineage requires new identities, all retired keys and no cycles',()=>{
 assert.equal(validateLineage([{from:'a',to:'x',operation:'split'},{from:'a',to:'y',operation:'split'}],['a','b'],['x','y','b']).length,2);
 assert.equal(validateLineage([{from:'a',to:'x',operation:'merge'},{from:'b',to:'x',operation:'merge'}],['a','b'],['x']).length,2);
 for(const edges of [[],[{from:'a',to:'x',operation:'split'}],[{from:'other',to:'x',operation:'merge'}],[{from:'a',to:'b',operation:'split'}]])assert.throws(()=>validateLineage(edges,['a','b'],['x','y']));
 assert.deepEqual(validateLineage([],['a','b'],['b','a']),[]);
});
test('RC14/15 chapter identity alone and generic technical purpose cannot cover proof/price/format',()=>{
 const req=[{id:'a',category:'qualification'},{id:'b',category:'format'}];const nodes=qualityPlan({schemaVersion:2,nodes:[n('n',['a','b'],{responses:[{requirementId:'a',kind:'method',detail:'通用技术实施方案'},{requirementId:'b',kind:'method',detail:'通用技术实施方案'}]})]},req,2);
 assert.equal(coverageQuality(nodes,req).length,2);assert.equal(coverageQuality(qualityPlan({schemaVersion:2,nodes:[n()]},[{id:'a'}],2),[{id:'a',category:'qualification'}]).length,0);
 assert.throws(()=>qualityPlan({schemaVersion:2,nodes:[n('n',['stale'])]},[{id:'a'}],2));
});
test('RC16/17 container vs independent parent content and infeasible minima are explicit',()=>{
 const raw={schemaVersion:2,nodes:[n('p',[],{role:'container',pages:2,minPages:0,responses:[]}),n('c',['a'],{parent:'p'})]};const fixed=reconcilePlanningBudget(raw,2);assert.equal(qualityPlan(fixed.value,[{id:'a'}],2)[0].pages,0);
 const content={schemaVersion:2,nodes:[n('p',[],{responses:[]}),n('c',['a'],{parent:'p'})]};assert.equal(qualityPlan(content,[{id:'a'}],4)[0].pages,2);assert.throws(()=>reconcilePlanningBudget(content,2));
 const tooSmall=qualityPlan({schemaVersion:2,nodes:[n('n',['a'],{pages:1,minPages:3})]},[{id:'a'}],1);const f=pageFeasibility(tooSmall,1);assert.equal(f.feasible,false);assert.equal(f.minimum,3);assert.equal(f.choices.length,2);assert.equal(tooSmall[0].requirements.length,1);
});
test('RC10/22 strict gaps distinguish facts/decisions and refuse invented tools, URLs and schema authority',()=>{
 const gap={key:'proof',detail:'待补真实资质证明',kind:'fact',blockingStage:'writing',requirements:['a'],materialVersionId:null};const raw={schemaVersion:2,nodes:[n('n',['a'],{gaps:[gap]})]};assert.equal(qualityPlan(raw,[{id:'a'}],2)[0].gaps[0].kind,'fact');
 for(const extra of [{tools:['shell']},{budget:99},{url:'file:///secret'},{tenantId:'other'}])assert.throws(()=>qualityPlan({...raw,...extra},[{id:'a'}],2));
 assert.throws(()=>qualityPlan({...raw,nodes:[n('n',['a'],{gaps:[{...gap,blockingStage:'never'}]})]},[{id:'a'}],2));
});

test('RC02/22 unreadable source interval identifies its exact anchor and blocks confirmation',()=>{const u={id:'u',sourceVersionId:'s',anchor:{kind:'derived-markdown-lines',startLine:12,endLine:12},text:'![扫描原件](image.png)'};assert.equal(sourceReadability([u])[0].anchor.startLine,12);assert.equal(sourceReadability([{...u,text:'原件不可读\uFFFD'}]).length,1);assert.deepEqual(sourceReadability([{...u,text:'正常可读的条款'}]),[]);});

test('RC05 same explicit root combines cross-batch members but changed conditions stay separate',()=>{const unit={id:'u',sourceVersionId:'s',text:'供应商提交证明材料',hash:textHash('供应商提交证明材料'),anchor:{}},r={key:'r1',text:'提交证明材料',category:'qualification',scope:'uncertain',citations:[{unitId:'u',quote:'供应商提交证明材料'}]},issue={key:'root',title:'相同标题',detail:'资格证明适用范围待确定',requirements:['r1'],options:['纳入','排除']};const v=extraction({requirements:[r,{...r,key:'r2'}],issues:[issue,{...issue,requirements:['r2']}]},[unit]);assert.equal(v.issues.length,1);assert.equal(v.issues[0].requirements.length,2);assert.equal(extraction({requirements:[r,{...r,key:'r2'}],issues:[issue,{...issue,detail:'另一独立条件',requirements:['r2']}]},[unit]).issues.length,2);});
