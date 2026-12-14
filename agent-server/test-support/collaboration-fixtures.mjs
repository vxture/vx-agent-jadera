// Deterministic capability responses only. Business state still uses the real
// project, source, fact, decision and workflow APIs and isolated PostgreSQL.
export const collaborationSources={
 materials:'必须提交实施方案\n实施范围：核对接口与联调结果，提供验收记录。\n须提供营业执照复印件\n须提供类似项目业绩合同复印件\n须提交投标报价表',
 choices:'必须提交实施方案\n必须提供上线验收记录\n方案范围存在互斥选择，验收方式存在互斥选择。',
};
export function collaborationResponse(input,response,mode){
 const body=JSON.parse(response.message.content);
 if(input.units){
  const source=input.units[0],proof=(key,text,category)=>({key,text,category,scope:'included',citations:[{unitId:source.id,quote:text}]});
  if(mode==='materials')body.requirements.push(proof('qualification','须提供营业执照复印件','qualification'),proof('performance','须提供类似项目业绩合同复印件','qualification'),proof('price','须提交投标报价表','business'));
  else{body.requirements[0].scope='uncertain';body.requirements.push({...proof('acceptance','必须提供上线验收记录','technical'),scope:'uncertain'});body.issues=[{key:'scope',title:'方案范围选择',detail:'存在两种互斥方案范围，需要用户明确选择。',requirements:['implementation'],options:['按范围一响应','按范围二响应']},{key:'acceptance',title:'验收方式选择',detail:'存在两种互斥验收方式，需要用户明确选择。',requirements:['acceptance'],options:['按方式一验收','按方式二验收']}];}
 }else if(body.nodes){
  const node=body.nodes[0],keys=mode==='materials'?['implementation','qualification','performance','price']:['implementation','acceptance'];
  body.nodes=keys.map((key,i)=>{const req=input.requirements.filter(r=>mode==='materials'?(key==='implementation'?r.category==='technical':key==='qualification'?r.text.includes('营业执照'):key==='performance'?r.text.includes('业绩'):r.text.includes('报价')):key==='implementation'?r.text.includes('实施方案'):r.text.includes('上线验收'));
   return {...node,key,title:({implementation:'实施方案',qualification:'资格证明',performance:'业绩证明',price:'投标报价',acceptance:'上线验收'})[key],pages:i===0?input.targetPages-keys.length+1:1,requirements:req.map(r=>r.id),responses:req.map(r=>({requirementId:r.id,kind:key==='price'?'price':['qualification','performance'].includes(key)?'proof':'method',detail:key==='price'?'提交经授权的本次报价表':key==='qualification'?'提交营业执照并核对主体':key==='performance'?'提交真实业绩合同并核对关联要求':'说明具体实施与验收步骤'}))};});
 }
 return {...response,message:{...response.message,content:JSON.stringify(body)}};
}
