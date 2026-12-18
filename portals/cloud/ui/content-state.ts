import type {ContentView} from './content';
export function truncatedTenderStep(view:ContentView|null){
 const child=view?.childExecution;
 if(view?.execution?.state!=='needs_input'||view.stage!=='tender-planning'||child?.state!=='failed')return undefined;
 return child.steps.find(step=>step.state==='failed'&&step.attempt?.errorCode==='CAPABILITY_OUTPUT_LIMIT');
}
export function cappedTenderPlanStep(view:ContentView|null){
 const step=truncatedTenderStep(view);
 return step?.key==='tender_plan'?step:undefined;
}
export function failedTenderReviewStep(view:ContentView|null){
 const child=view?.childExecution;
 if(view?.execution?.state!=='needs_input'||view.stage!=='tender-planning'||child?.state!=='failed')return undefined;
 return child.steps.find(step=>step.key==='tender_confirm'&&step.state==='failed'&&step.attempt?.errorCode==='CAPABILITY_PROTOCOL'
  &&child.calls.some(call=>call.stepId===step.stepId&&call.provider==='atlas'&&call.status==='succeeded'));
}

export function tenderChildInProgress(view:ContentView|null){
 return view?.execution?.state==='needs_input'&&view.stage==='tender-planning'
  &&['queued','running','verifying','waiting_retry','reconciling'].includes(view.childExecution?.state??'');
}

export function automaticContinuation(view:ContentView|null){
 if(view?.execution?.state!=='needs_input'||view.execution.desiredState!=='running')return null;
 return view.backgroundWork==='analysis'||view.backgroundWork==='writing'?view.backgroundWork:null;
}

export function executionAuthorizationRequired(view:ContentView|null){
 return view?.execution?.desiredState==='running'&&
  (view.execution.state==='authorization_required'||view.requiresExecutionAuthorization===true);
}

export function missingWritingGenerations(view:ContentView|null){
 const child=view?.childExecution;
 if(view?.execution?.state!=='needs_input'||view.execution.desiredState!=='running'||
   view.stage!=='writing-review'||child?.state!=='unknown_outcome'||child.desiredState!=='running'||
   child.steps.some(step=>step.leaseLive))return [];
 return child.steps.filter(step=>{
  if(step.state!=='unknown_outcome'||!/^w\d+u\d+s0$/.test(step.key))return false;
  const calls=child.calls.filter(call=>call.stepId===step.stepId&&call.status!=='not_sent');
  return calls.length===1&&calls[0]?.provider==='atlas'&&['sent','unknown'].includes(calls[0].status);
 });
}
export function contentSummary(view:ContentView|null){
 const execution=view?.execution;
 if(!execution)return {title:'准备编制',note:'小瑜贯通解读、编写与内容交付。',live:false};
 if(executionAuthorizationRequired(view))return {title:'等待恢复执行授权',note:'恢复授权后，小瑜从原任务接续，已保存的结果保留。',live:false};
 const notes:Record<string,string>={paused:'任务已暂停，已有成果保留。由你明确继续后再推进。',cancelled:'任务已停止，已有成果仍可查看。',failed:'处理未完成，请查看失败原因并重试可恢复的步骤。',authorization_required:'需要恢复原任务的有效授权，已有结果保留。',unknown_outcome:'正在核对原调用结果；确认前不会重复发起。',needs_input:'处理下列资料或实质选择后，小瑜继续原目标；独立内容仍可推进。',stale:'依据或配置已变化，请核对受影响内容后继续。'};
 if(cappedTenderPlanStep(view))return {title:'编制规划输出达到上限',note:'需求基线已保存，可以根据已确认的条款生成目录草案。',live:false};
 if(truncatedTenderStep(view))return {title:'解读输出达到上限',note:view?.tenderOutputCanRetry?'原件解析已保留。重试会从失败的解读步骤继续。':'原件解析已保留。请调整处理范围后再继续。',live:false};
 if(failedTenderReviewStep(view))return {title:'需求核验未通过',note:'已提取的要求和模型回执已保留，可从核验步骤继续。',live:false};
 if(execution.state==='needs_input'&&view?.stage==='writing-review'&&view.childExecution?.state==='unknown_outcome'){
  return {title:'正文调用结果待核对',note:missingWritingGenerations(view).length?'可以重新生成中断单元。新调用计入本任务额度，已有结果和调用记录继续保留。':'已保留调用记录。结果确认前，相关单元停止自动重试。',live:false};
 }
 if(execution.state==='needs_input'&&execution.desiredState==='running'&&view?.stage==='writing-review'&&
   view.childExecution?.desiredState==='running'&&view.childExecution.reason==='writing_regenerate'&&
   ['queued','running','verifying','waiting_retry','reconciling'].includes(view.childExecution.state)){
  return {title:'小瑜正在补写中断单元',note:'新的正文输出进入原任务核验。已完成内容继续保留。',live:true};
 }
 const continuation=automaticContinuation(view);
 if(continuation==='analysis')return {title:'小瑜准备接续解读',note:'已经具备接续条件，已完成的解读和核验会继续使用。',live:false};
 if(continuation==='writing')return {title:'小瑜准备接续正文',note:'已有依据满足接续条件，已采用章节继续保留。',live:false};
 if(execution.state==='needs_input'&&execution.desiredState==='running'&&
   (view?.backgroundWork==='draft'||view?.backgroundWork==='active'&&view.stage.startsWith('delivery-'))){
  return {title:'小瑜正在准备 Markdown 草稿',note:'草稿包含已采用正文，并标明仍缺正文的章节。',live:false};
 }
 if(tenderChildInProgress(view))return {title:'解读与规划进行中',note:'小瑜正在接续本阶段，已完成的步骤保留。',live:true};
 if(execution.state==='needs_input'&&execution.steps?.some(step=>step.key==='content_delivery'&&step.state==='needs_input')){
  return {title:'草稿已生成，交付条件待核对',note:'打开成果导出，查看草稿中的核对说明。',live:false};
 }
 const stopped=Object.hasOwn(notes,execution.state),independent=execution.state==='needs_input'&&!!view?.childExecution?.steps?.some(s=>s.leaseLive);
 const staleResult=execution.state==='succeeded'&&!!view?.deliveries.length&&view.deliveries.every(d=>d.status==='stale');
 const labels:Record<string,string>={'tender-planning':'解读与规划','writing-review':'正文编写与核验',complete:'内容稿已完成',waiting_retry:'正在承接下一阶段',queued:'准备开始'};
 return {title:staleResult?'内容已更新，成果需重新核对':stopped?execution.label:labels[view?.stage??'']??view?.childExecution?.label??execution.label,
  note:independent?'小瑜仍在推进已具备条件的内容；下列事项只影响相关部分。':staleResult?'已有成果保留为历史。请到成果导出核对当前内容，不把旧稿用于本次提交。':notes[execution.state]??(execution.state==='succeeded'?'内容稿已生成，可浏览和下载；正式版式与提交确认另行核验。':'小瑜按当前依据推进，你可以切换环节查看结果。'),
  live:independent||!stopped&&['queued','running','verifying','waiting_retry','reconciling'].includes(execution.state)};
}
/** One shared projection; an unavailable response is never an empty new job. */
export function mergeContentView(old:ContentView|null,next:ContentView):ContentView{
 if(!old?.execution)return next;
 if(!next.execution)throw Error('尚未读到当前任务记录，保留上次进展。');
 if(old.execution.runId!==next.execution.runId)return next;
 if(BigInt(next.execution.sourceSequence)<BigInt(old.execution.sourceSequence))return old;
 if(old.childExecution&&next.childExecution?.runId===old.childExecution.runId&&BigInt(next.childExecution.sourceSequence)<BigInt(old.childExecution.sourceSequence))return {...next,childExecution:old.childExecution};
 return next;
}
