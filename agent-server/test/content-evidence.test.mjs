import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceRequests} from '../dist/writing/evidence-gates.js';
import {contentBudget} from '../dist/content/workflow.js';
const unit=(key,text,category='qualification',extra={})=>({key,logicalKey:key,bidder:'',requirements:[{id:key,text,category}],evidence:[],...extra});
test('content facts are grouped by root cause while independent technical methods continue',()=>{
 const req=evidenceRequests([unit('a','须提供营业执照复印件'),unit('b','提供营业执照及社保证明'),unit('c','须配置接口并联调','technical')]);
 assert.equal(req.length,1);assert.equal(req[0].kind,'qualification');assert.deepEqual(req[0].units,['a','b']);assert.equal(req[0].requirements.length,2);
});
test('source requirements and unrelated material facts cannot impersonate bidder evidence',()=>{
 const item=unit('a','提供类似项目业绩');
 assert.equal(evidenceRequests([{...item,evidence:[{kind:'source',id:'q1',text:'招标要求',reference:'source'}]}]).length,1);
 const proof={kind:'enterprise',factId:'fact',fileVersionId:'file',requirementIds:['other']};
 assert.equal(evidenceRequests([{...item,bidder:'企业',evidence:[proof]}]).length,1);
 assert.equal(evidenceRequests([{...item,bidder:'企业',evidence:[{...proof,requirementIds:['a']}]}]).length,0);
});
test('quotation and commitments need their own confirmed fact, never the source ceiling',()=>{
 const item=unit('price','报价表列明实际投标报价','business',{bidder:'企业'});
 assert.equal(evidenceRequests([item])[0].kind,'price');
 assert.equal(evidenceRequests([{...item,evidence:[{kind:'enterprise',factId:'f',fileVersionId:'file',requirementIds:['price']}]}]).length,1);
 assert.equal(evidenceRequests([{...item,evidence:[{kind:'commitment',factId:'f',fileVersionId:'file',requirementIds:['price']}]}]).length,0);
 assert.equal(evidenceRequests([unit('method','接口规范、测试环境应在实施启动时核对','technical')]).length,0);
});
test('cross-stage budget is explicit, bounded and provider totals match',()=>{
 const b={calls:4,input:65536,output:8192,providers:{atlas:3,runos:1}};assert.deepEqual(contentBudget(b),b);
 for(const invalid of [undefined,{...b,calls:-1},{...b,calls:1001},{...b,providers:{atlas:4,runos:1}},{...b,input:Infinity}])assert.throws(()=>contentBudget(invalid),{code:'CONTRACT_INVALID'});
});
