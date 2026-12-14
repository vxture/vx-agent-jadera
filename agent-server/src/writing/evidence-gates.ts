import {digest} from '../execution/contracts.js';
import type {UnitPlan} from './context.js';

export interface EvidenceRequest {key:string;kind:string;title:string;requirements:string[];units:string[];reason:string}
const kinds=[
 {kind:'identity',title:'投标主体',test:/(响应函|授权代表|法定代表|投标人名称|服务商名称|供应商名称|企业名称|封面)/,reason:'补齐本版投标主体，确认响应主体与资料一致。'},
 {kind:'qualification',title:'资格证明',test:/(营业执照|资格证明|资质证|社保证明|信用中国|违法违规|失信|独立法人)/,reason:'提供真实资格证明并关联本版需求。'},
 {kind:'performance',title:'业绩与人员证明',test:/(业绩|类似项目|合同复印|履历|人员证书|项目经理.*经验)/,reason:'提供真实业绩或人员证明，不能以招标要求代替企业事实。'},
 {kind:'price',title:'报价与商务选择',test:/(报价表|报价金额|投标报价|总报价|分项报价|合同总额|付款.*承诺)/,reason:'确认实际报价或商务选择；采购上限不等于投标报价。'},
 {kind:'commitment',title:'响应承诺',test:/(响应函.*声明|声明.*真实|接受全部|无重大违法|不接受联合体|授权委托)/,reason:'确认投标方声明和承诺，并关联可追溯依据。'},
];
/** Conservative, source-specific requests. Category alone never supplies a fact. */
export function evidenceRequests(units:readonly UnitPlan[]):EvidenceRequest[]{
 const grouped=new Map<string,EvidenceRequest>();
 for(const unit of units)for(const requirement of unit.requirements){
  if(requirement.category==='technical'&&!/(须提供|须提交|应提供|必须提供|具备|具有|持有|已完成|本企业|本公司|我方|投标人应)/.test(requirement.text))continue;
  for(const rule of kinds){
   if(!rule.test.test(requirement.text))continue;
   const supported=rule.kind==='identity'?!!unit.bidder.trim():unit.evidence.some(e=>e.factId&&e.fileVersionId&&e.requirementIds?.includes(requirement.id)&&(rule.kind==='commitment'||rule.kind==='price'?e.kind==='commitment':e.kind==='enterprise'));
   if(supported)continue;
   let group=grouped.get(rule.kind);
   if(!group){group={key:digest({contract:'content-evidence-1',kind:rule.kind}),kind:rule.kind,title:rule.title,requirements:[],units:[],reason:rule.reason};grouped.set(rule.kind,group);}
   if(!group.requirements.includes(requirement.id))group.requirements.push(requirement.id);
   if(!group.units.includes(unit.key))group.units.push(unit.key);
  }
 }
 return [...grouped.values()];
}
