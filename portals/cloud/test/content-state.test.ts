import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeContentView,contentSummary,missingWritingGenerations,truncatedTenderStep,failedTenderReviewStep,cappedTenderPlanStep,tenderChildInProgress,automaticContinuation,executionAuthorizationRequired} from '../ui/content-state';
import type {ContentView} from '../ui/content';
const view=(sequence:string,childSequence:string)=>({execution:{runId:'parent',sourceSequence:sequence},childExecution:{runId:'child',sourceSequence:childSequence}} as ContentView);
test('content projection retains parent and live output when stale or missing snapshots arrive',()=>{
 const old=view('4','12');assert.equal(mergeContentView(old,view('3','13')),old);
 assert.equal(mergeContentView(old,view('4','11')).childExecution,old.childExecution);
 assert.equal(mergeContentView(old,view('4','13')).childExecution?.sourceSequence,'13');
 assert.throws(()=>mergeContentView(old,{execution:null} as ContentView));
});
test('parent pause and terminal states cannot present an old child as currently working',()=>{
 for(const state of ['paused','cancelled','failed','authorization_required','unknown_outcome','needs_input','stale','succeeded']){
  const v={execution:{state,label:state},childExecution:{state:'running',label:'旧调用'},stage:'writing-review',deliveries:[]} as unknown as ContentView;
  assert.equal(contentSummary(v).live,false);assert.notEqual(contentSummary(v).note,'小瑜按当前依据推进，你可以切换环节查看结果。');
 }
 const stale={execution:{state:'succeeded',label:'已完成'},deliveries:[{status:'stale'}]} as ContentView;
 assert.match(contentSummary(stale).title,/重新核对/);assert.match(contentSummary(stale).note,/历史/);
});

test('a truncated tender response exposes a technical retry rather than a business decision',()=>{
 const step={state:'failed',attempt:{errorCode:'CAPABILITY_OUTPUT_LIMIT'}};
 const value={execution:{state:'needs_input'},childExecution:{state:'failed',steps:[step]},stage:'tender-planning'} as unknown as ContentView;
 assert.equal(truncatedTenderStep(value),step);
 assert.equal(contentSummary(value).title,'解读输出达到上限');
 assert.equal(contentSummary(value).live,false);
 assert.equal(truncatedTenderStep({...value,stage:'writing-review'}),undefined);
});

test('failed review with a retained Atlas receipt has its own recovery state',()=>{
 const step={key:'tender_confirm',state:'failed',stepId:'review',attempt:{errorCode:'CAPABILITY_PROTOCOL'}};
 const call={stepId:step.stepId,provider:'atlas',status:'succeeded'};
 const value={execution:{state:'needs_input'},childExecution:{state:'failed',steps:[step],calls:[call]},stage:'tender-planning'} as unknown as ContentView;
 assert.equal(failedTenderReviewStep(value),step);
 assert.equal(contentSummary(value).title,'需求核验未通过');
 assert.equal(failedTenderReviewStep({...value,childExecution:{...value.childExecution!,calls:[]}}),undefined);
 const retry={...value,childExecution:{...value.childExecution!,state:'queued'}};
 assert.equal(tenderChildInProgress(retry),true);
 assert.equal(contentSummary(retry).title,'解读与规划进行中');
});
test('capped planning offers a baseline draft action independent of the extraction budget',()=>{
 const step={key:'tender_plan',state:'failed',attempt:{errorCode:'CAPABILITY_OUTPUT_LIMIT'}};
 const value={execution:{state:'needs_input'},childExecution:{state:'failed',steps:[step]},stage:'tender-planning',tenderOutputCanRetry:false} as unknown as ContentView;
 assert.equal(cappedTenderPlanStep(value),step);
 assert.equal(contentSummary(value).title,'编制规划输出达到上限');
 assert.equal(contentSummary(value).live,false);
});
test('an uncertain writing receipt has a technical waiting state',()=>{
 const value={execution:{state:'needs_input'},childExecution:{state:'unknown_outcome'},stage:'writing-review'} as unknown as ContentView;
 assert.equal(contentSummary(value).title,'正文调用结果待核对');
 assert.equal(contentSummary(value).live,false);
});
test('independent child work remains visible while only dependent content waits for human input',()=>{const v={execution:{state:'needs_input',label:'需要资料'},childExecution:{steps:[{leaseLive:true}]},deliveries:[]} as unknown as ContentView;assert.equal(contentSummary(v).live,true);assert.match(contentSummary(v).note,/已具备条件/);});

test('A child blocked on execution authorization has a distinct status and respects pause',()=>{
 const blocked={execution:{state:'needs_input',desiredState:'running',label:'需要你参与'},stage:'writing-review',requiresExecutionAuthorization:true} as ContentView;
 assert.equal(executionAuthorizationRequired(blocked),true);
 assert.equal(contentSummary(blocked).title,'等待恢复执行授权');
 assert.equal(contentSummary(blocked).live,false);
 const paused={...blocked,execution:{...blocked.execution!,state:'paused',desiredState:'paused',label:'已暂停'}};
 assert.equal(executionAuthorizationRequired(paused),false);
 assert.equal(contentSummary(paused).title,'已暂停');
});

test('Automatic writing and draft scheduling stay distinct from human input and live model output',()=>{
 const waiting={execution:{state:'needs_input',desiredState:'running',label:'需要你参与'},stage:'writing-review',deliveries:[]} as unknown as ContentView;
 const writing={...waiting,backgroundWork:'writing'} as const;
 const draft={...waiting,backgroundWork:'draft'} as const;
 assert.equal(automaticContinuation(writing),'writing');
 assert.equal(contentSummary(writing).title,'小瑜准备接续正文');
 assert.equal(contentSummary(writing).live,false);
 assert.equal(automaticContinuation(draft),null);
 assert.match(contentSummary(draft).title,/Markdown 草稿/);
 assert.match(contentSummary({...draft,stage:'delivery-test',backgroundWork:'active'}).title,/Markdown 草稿/);
 const paused={...writing,execution:{...writing.execution!,state:'paused',desiredState:'paused',label:'已暂停'}};
 assert.equal(automaticContinuation(paused),null);
 assert.equal(contentSummary(paused).title,'已暂停');
 assert.equal(contentSummary(waiting).title,'需要你参与');
});

test('a blocked delivery with a saved draft identifies the next user action',()=>{
 const v={execution:{state:'needs_input',steps:[{key:'content_delivery',state:'needs_input'}]}} as unknown as ContentView;
 assert.deepEqual(contentSummary(v),{title:'草稿已生成，交付条件待核对',note:'打开成果导出，查看草稿中的核对说明。',live:false});
});

test('only an unresolved writing generation with a single dispatched call offers regeneration',()=>{
 const step={stepId:'generate',key:'w0u1s0',state:'unknown_outcome',leaseLive:false};
 const call={provider:'atlas',stepId:step.stepId,status:'sent'};
 const value={execution:{state:'needs_input',desiredState:'running'},stage:'writing-review',
  childExecution:{state:'unknown_outcome',desiredState:'running',steps:[step],calls:[call]}} as unknown as ContentView;
 assert.equal(missingWritingGenerations(value).length,1);
 const progressing={...value,childExecution:{...value.childExecution!,state:'queued',reason:'writing_regenerate'}};
 assert.equal(contentSummary(progressing).title,'小瑜正在补写中断单元');
 assert.equal(contentSummary(progressing).live,true);
 assert.equal(missingWritingGenerations({...value,childExecution:{...value.childExecution!,
  steps:[{...value.childExecution!.steps[0]!,key:'w0u1s1'}]}}).length,0);
 assert.equal(missingWritingGenerations({...value,childExecution:{...value.childExecution!,
  calls:[...value.childExecution!.calls,...value.childExecution!.calls]}}).length,0);
 assert.equal(missingWritingGenerations({...value,childExecution:{...value.childExecution!,desiredState:'paused'}}).length,0);
});
