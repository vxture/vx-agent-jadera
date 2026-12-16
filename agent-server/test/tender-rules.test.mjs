import test from 'node:test';import assert from 'node:assert/strict';
import {cite,derivedUnits,extraction,planning,textHash,reviewedRequirements,reconcilePlanningBudget} from '../dist/tender/rules.js';
import {extractionGroups,mergeExtraction,decodePlanning} from '../dist/tender/batching.js';
import {tenderCommand} from '../dist/tender/service.js';
import {baselinePlanning} from '../dist/tender/baseline-plan.js';
import {coverageQuality,qualityPlan,pageFeasibility} from '../dist/tender/plan-quality.js';
import {readAtlas} from '../dist/capabilities/atlas.js';
const unit={id:'unit-1',sourceVersionId:'source',text:'应提交实施方案。商务20、技术50、价格30。',anchor:{},hash:textHash('应提交实施方案。商务20、技术50、价格30。')};
const item={key:'implementation',text:'提交实施方案',category:'technical',scope:'included',citations:[{unitId:unit.id,quote:'应提交实施方案。'}]};
test('R33 exact citations reject fabricated, changed-source, empty and invalid categories',()=>{
 assert.equal(extraction({requirements:[item],issues:[]},[unit]).requirements[0].citations[0].start,0);
 for(const r of [{...item,citations:[]},{...item,citations:[{unitId:unit.id,quote:'不存在'}]},{...item,category:'system'}])assert.throws(()=>extraction({requirements:[r],issues:[]},[unit]));
 assert.throws(()=>extraction({requirements:[item],issues:[]},[{...unit,hash:'a'.repeat(64)}]));
});
test('parsed Markdown citations restore escaped formula punctuation to the exact stored span',()=>{
 const source=String.raw`| Formula | Rates |
| --- | --- |
| deviation=(bid-base)/base\*100% | A\|B | `;
 const [derived]=derivedUnits('source',source);
 const parsed={...derived,id:'formula'};
 const quote='deviation=(bid-base)/base*100% | A|B';
 const original=String.raw`deviation=(bid-base)/base\*100% | A\|B`;
 const cited=cite({unitId:parsed.id,quote},[parsed]);
 assert.equal(cited.quote,original);
 assert.equal(parsed.text.slice(cited.start,cited.end),original);
 assert.equal(cited.hash,textHash(original));
 assert.throws(()=>cite({unitId:parsed.id,quote:quote.replace('100%','110%')},[parsed]));
 assert.throws(()=>cite({unitId:parsed.id,quote},[{...parsed,anchor:{kind:'original-page'}}]));
 const repeated=source+'\n'+source;
 assert.throws(()=>cite({unitId:parsed.id,quote},[{...parsed,text:repeated,hash:textHash(repeated)}]));
});
test('Capped planning preserves all adopted requirements and separates factual response types',()=>{
 const requirements=[
  {id:'r1',category:'technical',text:'实施接口联调'},
  {id:'r2',category:'qualification',text:'需营业执照'},
  {id:'r3',category:'business',text:'需细化报价'},
  {id:'r4',category:'delivery',text:'按采购人要求验收'},
  {id:'r5',category:'scoring',text:'业绩证明'},
 ];
 const result=baselinePlanning(requirements,10),nodes=qualityPlan(result,requirements,10);
 assert.deepEqual(nodes.flatMap(n=>n.requirements).sort(),requirements.map(r=>r.id));
 assert.equal(nodes.find(n=>n.key==='price').responses[0].kind,'price');
 assert.equal(nodes.find(n=>n.key==='qualification').responses[0].kind,'proof');
 assert.deepEqual(coverageQuality(nodes,requirements),[]);
 assert.equal(pageFeasibility(nodes,10).feasible,true);
 const compact=qualityPlan(baselinePlanning(requirements,4),requirements,4);
 assert.equal(pageFeasibility(compact,4).feasible,true);
 assert.deepEqual(compact.find(n=>n.key==='technical-delivery').requirements,['r1','r4']);
 assert.equal(pageFeasibility(qualityPlan(baselinePlanning(requirements,2),requirements,2),2).feasible,false);
});
test('R33 root grouping retains different duties and requires uncertain decisions',()=>{
 const r={...item,key:'r2',scope:'uncertain'};assert.throws(()=>extraction({requirements:[r],issues:[]},[unit]));
 const issue={key:'scope',title:'范围',detail:'待明确',requirements:['r2'],options:['纳入','排除']};
 assert.equal(extraction({requirements:[item,r],issues:[issue,issue]},[unit]).issues.length,1);
 const different={...item,key:'other',text:'另一义务'};assert.equal(extraction({requirements:[item,different],issues:[]},[unit]).requirements.length,2);
 assert.equal(extraction({requirements:[item,{...item,key:'same'}],issues:[]},[unit]).requirements.length,2);
});
test('R33 derived anchors report lines rather than original pages',()=>{const u=derivedUnits('source','标题\n\n|要求|说明|\n|a|b|');assert.equal(u.length,2);assert.equal(u[1].anchor.startLine,3);assert.equal(u[1].anchor.originalPage,false);assert.throws(()=>derivedUnits('s',''));});
test('R33 coverage budget hierarchy and stable edit identities reject invalid plans',()=>{
 const node={key:'n1',parent:null,title:'方案',purpose:'响应实施要求',pages:4,requirements:['r1']};assert.equal(planning({nodes:[node]},[{id:'r1'}],4).length,1);
 for(const n of [{...node,pages:3},{...node,parent:'n1'},{...node,requirements:[]},{...node,requirements:['other']}])assert.throws(()=>planning({nodes:[n]},[{id:'r1'}],4));
 assert.throws(()=>planning({nodes:[node]},[{id:'r1'}],4,['old']));
});
test('R33 natural batches compact source aliases and retain cross-batch issue references',()=>{
 const units=Array.from({length:95},(_,i)=>({...unit,id:'unit-'+i,text:'原文'+i,hash:textHash('原文'+i)})),groups=extractionGroups(units);assert.equal(groups.length,2);assert.deepEqual(groups.flat().map(u=>u.id),units.map(u=>u.id));
 const aliases=new Map([['u1',unit.id]]),raw={requirements:[{...item,citations:[{unitId:'u1',quote:'应提交实施方案。'}]}],issues:[]};const a=mergeExtraction(raw,{requirements:[],issues:[]},[unit],aliases,'b0_');assert.equal(a.requirements[0].key,'b0_implementation');assert.equal(a.requirements[0].citations[0].unitId,unit.id);assert.throws(()=>mergeExtraction({...raw,requirements:[{...raw.requirements[0],key:undefined}]},{requirements:[],issues:[]},[unit],aliases,''));
});
test('R33 complete length termination retains usage and partial text without claiming a usable answer',async()=>{
 const content='data: '+JSON.stringify({type:'text',delta:'{"requirements":['})+'\n\ndata: '+JSON.stringify({type:'done',modelCode:'fixture',finishReason:'length',usage:{promptTokens:10,completionTokens:2048,totalTokens:2058}})+'\n\ndata: [DONE]\n\n';
 const response=await readAtlas({status:200,headers:{'content-type':'text/event-stream'},body:(async function*(){yield Buffer.from(content);})()},async()=>{},'length-fixture',new AbortController().signal);assert.equal(response.finishReason,'length');assert.equal(response.usage.completionTokens,2048);assert.throws(()=>JSON.parse(response.message.content));
});
test('R33 compact planning aliases bind exact server identities and reject invented references',()=>{
 const node={key:'implementation',parent:null,title:'实施方案',purpose:'响应要求',pages:4,requirements:['r1']},aliases=new Map([['r1','exact-revision-id']]);
 const value=decodePlanning({nodes:[node],reviews:[{issueId:'i1'}]},aliases,new Map([['i1','exact-issue-id']]));assert.equal(value.reviews[0].issueId,'exact-issue-id');assert.deepEqual(value.nodes[0].requirements,['exact-revision-id']);planning({nodes:value.nodes},[{id:'exact-revision-id'}],4);
 assert.throws(()=>planning(decodePlanning({nodes:[{...node,requirements:['other']}]},aliases),[{id:'exact-revision-id'}],4));
});
test('R33 domain commands require explicit immutable envelopes and reject model authority fields',()=>{
 const c={schemaVersion:1,requestId:'request-1',idempotencyKey:'key-1',expectedRevision:'1',payload:{text:'待审修订'}};assert.equal(tenderCommand(c).expectedRevision,'1');
 for(const bad of [{...c,tools:['execute_script']},{...c,schemaVersion:2},{...c,idempotencyKey:''},{...c,expectedRevision:-1}])assert.throws(()=>tenderCommand(bad));
});
test('R33 review corrections require current identities and exact evidence without changing scope or choices',()=>{
 const repair={requirementId:'rev1',text:'提交详细方案',citations:item.citations},review={issueId:'issue1',disposition:'source_warning',reason:'原文可核',citations:item.citations},read=v=>reviewedRequirements(v,[{id:'issue1'}],[unit],[{id:'rev1'}],new Map());
 assert.equal(read({repairs:[repair],reviews:[review]}).repairs[0].requirementId,'rev1');
 for(const bad of [{repairs:[{...repair,scope:'excluded'}],reviews:[review]},{repairs:[{...repair,requirementId:'stale'}],reviews:[review]},{repairs:[repair,repair],reviews:[review]},{repairs:[{...repair,citations:[{unitId:unit.id,quote:'编造'}]}],reviews:[review]},{repairs:[],reviews:[{...review,choice:1}]},{repairs:[],reviews:[]}])assert.throws(()=>read(bad));
});
test('R33 explicit container repair preserves independent parent content even at equal totals',()=>{
 const n=(key,parent,pages,role='content')=>({key,parent,pages,title:key,purpose:'原规划',requirements:['r1'],role,minPages:role==='content'?1:0,responses:[],gaps:[]});
 const raw={schemaVersion:2,nodes:[{...n('p',null,4,'container'),requirements:[]},n('a','p',1),n('b','p',3)]};
 const fixed=reconcilePlanningBudget(raw,4);assert.equal(fixed.value.nodes[0].pages,0);assert.equal(fixed.correction.originalTotal,8);assert.equal(raw.nodes[0].pages,4);
 assert.throws(()=>reconcilePlanningBudget({...raw,nodes:raw.nodes.map(n=>({...n,role:'content'}))},4));
 const legacy={nodes:raw.nodes.map(({role,minPages,responses,gaps,...n})=>n)};assert.throws(()=>reconcilePlanningBudget(legacy,4));
 const actual={...raw,nodes:raw.nodes.map(n=>({...n,role:'content'}))};assert.equal(reconcilePlanningBudget(actual,8).value.nodes[0].pages,4);
});
