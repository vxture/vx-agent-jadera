import test from 'node:test';import assert from 'node:assert/strict';
import {chapterContent,deterministicReview,normalizeSourceClaims,semanticReview,repairContent,windows} from '../dist/writing/content.js';
import {citedProjectProfile} from '../dist/writing/source-profile.js';
import {textHash} from '../dist/tender/rules.js';

test('Project profile requires a verified title span in the same main source table', () => {
 const requirement={id:'profile-req',category:'business',text_content:'分列项目名称和采购人'};
 const title='| **项目名称** | 正确项目 |';
 const buyer='| **采购人** | 正确采购单位 |';
 const extract=(text,start=text.lastIndexOf(title),sourceVersionId='main')=>{
  const citation={requirement_revision_id:requirement.id,quote:title,quote_hash:textHash(title),span:{start,end:start+title.length}};
  const unit={id:'unit',sourceVersionId,text,hash:textHash(text),anchor:{kind:'derived-markdown-lines'}};
  return citedProjectProfile(requirement,citation,unit,'main');
 };
 const profile=[title,buyer].join('\r\n');
 const duplicateTitle=[title,'| **采购人** | 其他单位 |','','另一份项目资料','',profile].join('\n');
 assert.deepEqual(extract(duplicateTitle),{text:profile,hash:textHash(profile)});
 assert.equal(extract(profile,0,'attachment'),null);
 assert.equal(extract(profile,1),null);
 assert.equal(extract([title,'',buyer].join('\r\n')),null);
 assert.equal(extract([profile,'| **招标人** | 另一家 |'].join('\n')),null);
});
const req=[{id:'r1',text:'提交具体实施方案',category:'technical'}],proof=[{id:'q1',kind:'source',text:'服务期30天',hash:'a'.repeat(64),reference:'source',unitId:'unit',fileVersionId:null,factId:null}];
const block={id:'b1',kind:'paragraph',claim:'proposal',requirements:['r1'],evidence:[],text:'逐项核对材料和调试需求，形成实施方案和验收记录。'},content={schemaVersion:1,blocks:[block]};
test('W34-10 structured tables retain rows and reject executable or malformed content',()=>{
 const {text,...fields}=block;const table={...fields,kind:'table',columns:['环节','交付物'],rows:[['需求核对','需求矩阵'],['调试','核验记录']]};assert.equal(chapterContent({schemaVersion:1,blocks:[{...table,text:'范围说明'}]},req,proof).blocks[0].text,'范围说明');assert.deepEqual(chapterContent({schemaVersion:1,blocks:[table]},req,proof).blocks[0].rows,table.rows);
 for(const raw of [{schemaVersion:1,blocks:[]},{...content,blocks:[block,block]},{...content,blocks:[{...block,text:'<script>alert(1)</script>'}]},{...content,blocks:[{...table,rows:[['缺列']]}]},{...content,blocks:[{...block,requirements:['foreign']}]}])assert.throws(()=>chapterContent(raw,req,proof));
});
test('W34-06/18 facts, numeric contradictions, commitments and placeholders block adoption',()=>{
 for(const patch of [{claim:'enterprise',text:'本公司具有资格证明'},{claim:'commitment',text:'我方承诺服务20天'},{claim:'source',text:'服务期60天',evidence:['q1']},{text:'我司已完成多个项目'},{text:'待补充实施方案'}])assert(deterministicReview({schemaVersion:1,blocks:[{...block,...patch}]},req,proof).some(f=>f.severity==='blocking'));
 assert.equal(deterministicReview(content,req,proof).length,0);assert.equal(deterministicReview({...content,blocks:[{...block,text:'请求体模板采用占位符变量填充，记录实施配置及验证结果。'}]},req,proof).length,0);
});
test('W34-19 hanging requirement IDs and generic self-scores cannot pass independent review',()=>{
 assert.throws(()=>semanticReview({score:100},content,req));assert.throws(()=>semanticReview({coverage:[],findings:[]},content,req));
 const f=semanticReview({coverage:[{requirementId:'r1',result:'satisfied',blocks:[],reason:'没有定位'}],findings:[]},content,req);assert.equal(f[0].severity,'blocking');
});
test('W34-21 repair cannot rewrite unrelated blocks or inject unsupported IDs',()=>{
 const prior={schemaVersion:1,blocks:[block,{...block,id:'b2',text:'保留采购人确认的材料核对步骤。'}]};assert.throws(()=>repairContent({schemaVersion:1,blocks:[{...block,text:'修复后的步骤'}, {...block,id:'b2',text:'删除原意'}]},prior,['b1'],req,proof));assert.equal(repairContent({...prior,blocks:[{...block,text:'修复后的具体实施步骤'},prior.blocks[1]]},prior,['b1'],req,proof).blocks[1].text,prior.blocks[1].text);
});
test('W34-13 each rolling writing window stays below 32 steps',()=>{const groups=windows(Array.from({length:41},(_,i)=>i));assert.equal(groups.flat().length,41);assert(groups.every(g=>g.length*5+2<=32));assert.throws(()=>windows([1],5));});

test('Tender procedure quotes and a matching section heading keep their words and evidence when reclassified',()=>{
 const quote=(id,text)=>({...proof[0],id,text});
 const cited=[quote('q3','服务商自行承担全部响应编制、递交相关费用，采购人不承担该部分任何费用'),
  quote('q4','5. 采购性质：框架协议采购'),quote('q5','确定成交服务商后，向其发出成交通知书，双方签订实施开发服务合同')];
 const heading={...block,id:'heading',kind:'heading',level:2,claim:'source',text:'商务条款响应'};
 const fees={...block,id:'fees',claim:'commitment',evidence:['q3'],text:'响应编制、递交相关费用：'+cited[0].text+'。'};
 const contract={...block,id:'contract',claim:'commitment',evidence:['q4','q5'],text:'成交与合同：'+cited[2].text+'；采购性质为框架协议采购。'};
 const original={schemaVersion:1,blocks:[heading,fees,contract]};
 assert.equal(deterministicReview(original,req,cited).filter(f=>f.severity==='blocking').length,3);
 const normalized=normalizeSourceClaims(original,heading.text,cited);
 assert.deepEqual(normalized.blocks,[{...heading,claim:'proposal'},{...fees,claim:'source'},{...contract,claim:'source'}]);
 assert.deepEqual(deterministicReview(normalized,req,cited),[]);
 const altered=[
  {...heading,text:'我方承诺服务期30天'},
  {...fees,text:'我方承诺：'+cited[0].text+'。'},
  {...fees,text:fees.text.replace('采购人不承担','采购人承担')},
  {...fees,text:fees.text.replace('全部','一半')},
  {...fees,evidence:['q4']},
  {...fees,claim:'enterprise'},
  {...contract,text:contract.text+'；采购性质：框架协议采购。'},
 ];
 for(const entry of altered){
  const sample={schemaVersion:1,blocks:[entry]};
  assert.equal(normalizeSourceClaims(sample,heading.text,cited),sample);
  assert(deterministicReview(sample,req,cited).some(f=>f.severity==='blocking'));
 }
});
