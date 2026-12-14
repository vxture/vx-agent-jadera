import {createTenderWorkflow} from '../dist/tender/workflow.js';
import {createWritingWorkflow} from '../dist/writing/workflow.js';
import {METHOD} from '../dist/tender/rules.js';
import {syntheticServices} from './r33-fixtures.mjs';
import {cmd} from './r31-fixtures.mjs';
import {settings} from './r21-fixtures.mjs';
export function writingServices(flags={}){
 const calls=[];
 return {calls,token:async()=> 'fixture-ticket',runos:async()=>{throw Error('No parsing in writing');},atlas:async(input,progress,signal)=>{
  signal.throwIfAborted();const c=JSON.parse(input.messages[1].content),review=!!c.content&&!c.allowedBlocks;calls.push({review,maxTokens:input.maxTokens,context:c});
  let result;
  const reasoningChars=flags.hold?(await flags.hold(input,progress,signal))??0:0;
  if(review)result={coverage:c.requirements.map(r=>({requirementId:r.id,result:'satisfied',blocks:c.content.blocks.filter(b=>b.requirements.includes(r.id)).map(b=>b.id),reason:'正文说明了实施步骤、资料和交付核对方式'})),findings:flags.repair&&calls.filter(c=>c.review).length===1?[{key:'detail',category:'structure',severity:'error',blocks:[c.content.blocks[0].id],requirements:[c.requirements[0].id],description:'实施步骤需要补充核对方法'}]:[]};
  else result={schemaVersion:1,blocks:[{id:'b1',kind:'paragraph',claim:'proposal',requirements:c.requirements.map(r=>r.id),evidence:flags.evidence?c.evidence.map(e=>e.id):[],text:'实施时先核对输入材料与需求清单，再逐项开展调试和结果验证；将发现的问题记录并修正，交付实施方案及对应核验记录，供采购人逐项核对。'}]};
  const content=flags.bad?'{}':JSON.stringify(result);await progress({textChars:content.length,reasoningChars,hasData:true,providerRequestId:input.requestId});
  return {message:{role:'assistant',content},modelCode:'fixture',usage:{promptTokens:20,completionTokens:40,totalTokens:60},finishReason:flags.length?'length':'stop',counts:{textChars:content.length,reasoningChars:0}};
 }};
}
export async function writingFixture(env,{chapters=2,flags={},options={},waiting=false,material=false,requirementCount=1}={}){
 const f=await env.fixture(),value=await f.setup();value.version.requirements.targetPages=Math.max(4,chapters);if(material){value.version.bidder='合成测试企业';value.files.push(await f.upload('合成测试企业已形成内部实施记录。仅供开发验收。','enterprise-fixture.md','asset'));}const project=await f.start(value);
 const tenderServices=syntheticServices(),extract=tenderServices.atlas;tenderServices.atlas=async(...args)=>{const response=await extract(...args);if(requirementCount===1||!JSON.parse(args[0].messages[1].content).units)return response;const value=JSON.parse(response.message.content);value.requirements=Array.from({length:requirementCount},(_,i)=>({...value.requirements[0],key:'implementation-'+i}));return {...response,message:{...response.message,content:JSON.stringify(value)}};};
 const tender=createTenderWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,services:tenderServices,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{}});
 await tender.start(project.projectId,project.versionId,{method:METHOD,autoConfirm:true,autoPlan:true},'0');for(let i=0;i<4;i++)await tender.tick('prepare');
 let v=await tender.read(project.projectId,project.versionId);const n=v.nodes[0],spec=n.section_spec;
 const nodes=Array.from({length:chapters},(_,i)=>({key:chapters===1?spec.logicalKey:'part-'+i,parent:null,title:'实施单元'+i,role:'content',minPages:1,purpose:spec.purpose,pages:i===0?value.version.requirements.targetPages-chapters+1:1,requirements:v.requirements.map(r=>r.id),responses:spec.responses.map(r=>({...r,detail:r.detail+'，负责单元'+i})),gaps:waiting&&i===0?[{key:'fact',kind:'fact',detail:'需要企业履历证明',blockingStage:'writing',requirements:v.requirements.map(r=>r.id),materialVersionId:null}]:[]}));
 await tender.service.editPlanning(f.scope,project.projectId,project.versionId,cmd({plan:{schemaVersion:2,nodes},lineage:chapters===1?[]:nodes.map(n=>({from:spec.logicalKey,to:n.key,operation:'split'}))},v.workflow.rev));
 const services=writingServices(flags),compose=(extra={})=>createWritingWorkflow({persistence:f.persistence,files:f.files,getScope:f.getScope,services,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{},...options,...extra});
 const workflow=compose();
 const prepare=async(autoAdopt=true,manual=false,keys=[])=>{const s=await workflow.read(project.projectId,project.versionId);return workflow.start(project.projectId,project.versionId,cmd({autoAdopt,chapterKeys:keys,handoffHash:s.handoff.hash},s.workflow?.rev??'0'),manual);};
 const read=()=>workflow.read(project.projectId,project.versionId);
 const finish=async(limit=40)=>{for(let i=0;i<limit;i++){if(!await workflow.tick('writing-test'))break;}return read();};
 return {...f,...project,tender,workflow,services,compose,prepare,read,finish};
}
