export function syntheticServices(flags={}){
 const calls={model:0,parse:0};
 return {calls,token:async()=> 'fixture-ticket',runos:async()=>{throw Error('Plain text must not parse remotely');},atlas:async(input,progress,signal)=>{
  signal.throwIfAborted();calls.model++;const context=JSON.parse(input.messages[1].content);let result;
  if(context.units){const unit=context.units[0];result={requirements:[{key:'implementation',text:'必须提交实施方案',category:'technical',scope:flags.uncertain?'uncertain':'included',citations:[{unitId:unit.id,quote:flags.badQuote?'不存在的引用':unit.text.split('\n')[0]}]}],issues:flags.uncertain?[{key:'scope',title:'需明确范围',detail:'存在两个互斥范围',requirements:['implementation'],options:['纳入','排除']}]:[]};}
  else result={schemaVersion:2,nodes:[{key:'implementation',parent:null,title:'实施方案',role:'content',minPages:1,purpose:'响应已确认要求',pages:context.targetPages,requirements:context.requirements.map(r=>r.id),responses:context.requirements.map(r=>({requirementId:r.id,kind:'method',detail:'说明实施步骤、交付清单和核验方法'})),gaps:[]}]};
  if(!context.units&&!context.sourceEvidence&&flags.parentRollup)result.nodes=[{...result.nodes[0],key:'parent',role:'container',minPages:0,requirements:[],responses:[]}, {...result.nodes[0],parent:'parent'}];
  if(context.units&&flags.warning)result.issues=[{key:'source-warning',title:'来源需核对',detail:'该要求可能已有明确原文',requirements:['implementation'],options:['选择一','选择二']}];
  if(context.sourceEvidence)result={repairs:flags.repair?[{requirementId:context.requirements[0].id,text:'必须提交详细实施方案',citations:[{unitId:context.sourceEvidence[0].unitId,quote:context.sourceEvidence[0].text.split('\n')[0]}]}]:[],reviews:context.issues.map(i=>({issueId:i.id,disposition:flags.needsInput?'needs_input':'source_warning',reason:'全文原文已明确，保留提示而不代作商务选择。',citations:[{unitId:context.sourceEvidence[0].unitId,quote:context.sourceEvidence[0].text.split('\n')[0]}]}))};
  if(context.units&&flags.duplicates)result.requirements.push({...result.requirements[0],key:'implementation-copy'});
  if(flags.unknown)throw Error('sent then disconnected');
  const content=JSON.stringify(result);await progress({textChars:content.length,reasoningChars:0,hasData:true,providerRequestId:input.requestId});
  return {message:{role:'assistant',content},modelCode:'fixture',usage:{promptTokens:20,completionTokens:40,totalTokens:60},finishReason:flags.length?'length':'stop',counts:{textChars:content.length,reasoningChars:0}};
 }};
}
