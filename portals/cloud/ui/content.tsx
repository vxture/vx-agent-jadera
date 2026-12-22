'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Button,Icon,DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from '@vxture/design-system';
import {requestDestination,progressTime,type ContentRequest} from './content-requests';
import {writingApi} from './writing';
import type {Execution} from './tender';
import type {StageFact} from './workflow-nav';
import {mergeContentView,contentSummary,truncatedTenderStep,failedTenderReviewStep,cappedTenderPlanStep,tenderChildInProgress,missingWritingGenerations,automaticContinuation,executionAuthorizationRequired} from './content-state';
import {ERROR_DEFINITIONS} from '../../../agent-server/dist/errors.js';

export type ContentView={available?:boolean;budget:{calls:number};fingerprint:string;inputRefresh?:{allowed:boolean;reason:string}|null;execution:Execution|null;childExecution:Execution|null;tenderOutputCanRetry?:boolean;requiresExecutionAuthorization?:boolean;backgroundWork?:'active'|'analysis'|'writing'|'draft'|null;stage:string;evidenceRequests:ContentRequest[];waiting:{key:string;reasons:string[]}[];progress:{completed:number;total:number};deliveries:{id:string;status:string;entries:{name:string;bytes:string;hash:string}[]}[];observedAt:string;stageFacts?:Record<string,StageFact>};
export type ContentSnapshot={projectId:string;versionId:string;view:ContentView|null;stale:boolean;error:string;loginHref?:string};
export function ContentProgress({snapshot,detailed=false}:{snapshot:ContentSnapshot;detailed?:boolean}){
 const v=snapshot.view,e=v?.execution,c=v?.childExecution,active=c?.steps.filter(s=>s.leaseLive).at(-1)??c?.steps.find(s=>s.state==='running'||s.state==='verifying')??c?.steps.find(s=>s.state==='failed'&&s.attempt?.errorCode),attempt=active?.attempt;
 const summary=contentSummary(v),phaseFacts=Object.values(v?.stageFacts??{}),done=phaseFacts.filter(f=>f.status==='complete').length,skipped=phaseFacts.filter(f=>f.status==='not_required').length;const skippedNote=skipped?' · '+skipped+' 项无需处理':'';const phaseCount=phaseFacts.length?`${done} / ${phaseFacts.length} 个环节已完成${skippedNote}`:'正在读取六环节状态';
 return <div className={'content-progress'+(detailed?' detailed':' compact')} aria-label="整版编制进展">
  <div className="content-progress-title"><span className="cloud-ai-dot"/><strong>{summary.title}</strong><span className="content-stage-count">{e?phaseCount:'小瑜贯通六环节，自动连续编制'}</span>{snapshot.stale&&<output className="cloud-tag">{snapshot.loginHref?'登录已失效':'连接待恢复'}{e?' · 保留上次进展':''}</output>}</div>
  {detailed&&<><p className="content-note">{summary.note}</p><ol className="content-phase-list">{['解读与规划','正文编写与核验','组装内容稿'].map((label,i)=><li key={label} className={(v?.progress.completed??0)>i?'done':(v?.progress.completed??0)===i?'current':''}><span>{(v?.progress.completed??0)>i?'✓':i+1}</span>{label}</li>)}</ol></>}
  {attempt&&summary.live&&!snapshot.loginHref&&<div className="content-live-counts"><span>正文 <b>{Number(attempt.textChars).toLocaleString('zh-CN')}</b> 字</span><span>思考 <b>{Number(attempt.reasoningChars).toLocaleString('zh-CN')}</b> 字</span><small>{attempt.lastDataAt?'最近收到：'+progressTime(attempt.lastDataAt):'等待当前调用返回数据'}</small></div>}
  {snapshot.error&&<p className="content-sync-feedback" role="status">{snapshot.error}</p>}
  {snapshot.loginHref&&<Button asChild size="sm" variant="outline"><a href={snapshot.loginHref}>重新登录并返回编制</a></Button>}
  {attempt?.errorCode&&Object.hasOwn(ERROR_DEFINITIONS,attempt.errorCode)&&<p>{ERROR_DEFINITIONS[attempt.errorCode as keyof typeof ERROR_DEFINITIONS].message}</p>}
  {detailed&&<><p className="content-note">从解读、编写到内容组装，各视图共享同一份编制进展。</p><div className="content-request-list">{v?.evidenceRequests.map(r=>{const action=requestDestination(snapshot.projectId,snapshot.versionId,r);return <article key={r.key}><strong>{r.title}</strong><p>{r.reason}</p><small>影响 {r.requirements.length} 项要求 · {r.units.length} 个编写单元</small><a className="cloud-link-button" href={action.href}>{action.label}<Icon name="arrow-right"/></a><small>{action.hint}</small>{['qualification','performance','price','commitment'].includes(r.kind??'')&&<a href={`/projects/${snapshot.projectId}/versions/${snapshot.versionId}/edit?focus=materials&unit=${encodeURIComponent(r.units[0]??'')}`}>添加本版资料</a>}</article>;})}</div>{!!v?.waiting.length&&!v.evidenceRequests.length&&<p>核对当前编制条件后继续，已有成果保持可查看。</p>}<p className="content-note">缺资料时仅暂停相关内容；原件只读，人工稿始终保留。</p>{!!v?.deliveries.length&&<a className="cloud-link-button" href={`/projects/${snapshot.projectId}/versions/${snapshot.versionId}/export`}>查看内容成果<Icon name="arrow-right"/></a>}</>}
 </div>;
}
export function ContentController({minimal=false,visible=true,projectId,versionId,profileKey,canWrite,onSnapshot,onOpenAssistant}: {minimal?:boolean;visible?:boolean;projectId:string|null;versionId:string|null;profileKey:string;canWrite:boolean;onSnapshot:(s:ContentSnapshot|null)=>void;onOpenAssistant:()=>void}){
 const [location,setLocation]=useState<{projectId:string;versionId:string}|null>(null),[snapshot,setSnapshot]=useState<ContentSnapshot|null>(null),[busy,setBusy]=useState(false);const generation=useRef(0),current=useRef<ContentSnapshot|null>(null);
 const locationKey=useRef(''),polling=useRef<number|null>(null);
 useEffect(()=>{let next:{projectId:string;versionId:string}|null=null;if(profileKey){if(projectId&&versionId){next={projectId,versionId};sessionStorage.setItem('jadera-content-location:'+profileKey,JSON.stringify(next));}else try{const v=JSON.parse(sessionStorage.getItem('jadera-content-location:'+profileKey)??'null'),uuid=/^[a-f0-9-]{36}$/i;if(v&&uuid.test(v.projectId)&&uuid.test(v.versionId))next=v;}catch{/* Saved location has no authority. */}}const key=next?profileKey+':'+next.projectId+':'+next.versionId:'';if(key===locationKey.current)return;locationKey.current=key;generation.current++;current.current=null;setSnapshot(null);setBusy(false);onSnapshot(null);setLocation(next);},[projectId,versionId,profileKey,onSnapshot]);
 const publishFailure=useCallback((error:unknown,n:number,action=false)=>{
  if(!location||n!==generation.current)return;
  const expired=error instanceof Error&&'status' in error&&error.status===401;
  const previous=current.current;
  if(previous?.loginHref&&!expired)return;
  const root=`/projects/${location.projectId}/versions/${location.versionId}/`;
  const returnTo=window.location.pathname.startsWith(root)?window.location.pathname+window.location.search:root+'export';
  const next={...location,view:previous?.view??null,stale:!action||expired||!!previous?.stale,
   error:expired?'重新登录后返回此版本，继续查看原任务和已保存成果。':error instanceof Error?error.message:'暂时无法同步，请重试。',
   ...(expired?{loginHref:'/auth/login?returnTo='+encodeURIComponent(returnTo)}:{})};
  current.current=next;setSnapshot(next);onSnapshot(next);
 },[location,onSnapshot]);
 const sync=useCallback(async()=>{
  const n=generation.current;
  if(!location||polling.current===n)return;
  const base=`projects/${location.projectId}/versions/${location.versionId}/content`;
  polling.current=n;
  try{const incoming=await writingApi<ContentView>(base);if(n!==generation.current)return;const view=mergeContentView(current.current?.view??null,incoming),next={...location,view,stale:false,error:''};current.current=next;setSnapshot(next);onSnapshot(next);}
  catch(e){publishFailure(e,n);}
  finally{if(polling.current===n)polling.current=null;}
 },[location,onSnapshot,publishFailure]);
 useEffect(()=>{void sync();const timer=setInterval(()=>{if(!current.current?.loginHref)void sync();},2000);window.addEventListener('focus',sync);return()=>{clearInterval(timer);window.removeEventListener('focus',sync);};},[sync]);
 async function action(operation:'start'|'refresh'|'pause'|'resume'|'cancel'|'continue'|'retrySelected'|'retryTender'|'regenerateWriting'){
  if(!location||!snapshot?.view||snapshot.loginHref||busy)return;setBusy(true);onOpenAssistant();const n=generation.current,base=`projects/${location.projectId}/versions/${location.versionId}/content`;
  try{const e=snapshot.view.execution,key=crypto.randomUUID();if(operation==='start'||operation==='refresh')await writingApi(base+'/'+operation,{schemaVersion:1,requestId:key,idempotencyKey:key,expectedRevision:operation==='refresh'?e!.revision:'0',payload:{fingerprint:snapshot.view.fingerprint}});
   else if(operation==='retryTender'){
    const view=snapshot.view,child=view.childExecution;
    const step=(view.tenderOutputCanRetry?truncatedTenderStep(view):undefined)??failedTenderReviewStep(view)??cappedTenderPlanStep(view);
    if(!child||!step)return;
    await writingApi(`projects/${location.projectId}/versions/${location.versionId}/workflow/control`,{
     schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:child.revision,operation:'retrySelected',
     payload:{runId:child.runId,stepIds:[step.stepId]},
    });
   }
   else if(operation==='regenerateWriting'){
    const child=snapshot.view.childExecution,steps=missingWritingGenerations(snapshot.view);
    if(!child||!steps.length)return;
    await writingApi(`projects/${location.projectId}/versions/${location.versionId}/writing/control`,{
     schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:child.revision,operation:'retrySelected',
     payload:{runId:child.runId,stepIds:steps.map(step=>step.stepId)},
    });
   }
   else{if(!e)return;const q=e.requests[0],decide=operation==='continue'&&q;await writingApi(base+'/control',{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:e.revision,operation:decide?'decide':operation==='continue'?'resume':operation,payload:{runId:e.runId,...(operation==='retrySelected'?{stepIds:e.steps.filter(s=>s.state==='failed').map(s=>s.stepId)}:{}),...(decide?{requestId:q.id,fingerprint:q.fingerprint,choice:'continue'}:{})}});}await sync();
  }catch(e){publishFailure(e,n,true);}finally{if(n===generation.current)setBusy(false);}
 }
 if(!visible)return null;
 if(snapshot?.view?.available===false)return minimal?<section className="content-controller" role="status"><p>小瑜自动编制服务暂未就绪。原文件与已有内容保留，请稍后重新读取。</p><Button variant="outline" onClick={()=>void sync()}>重新读取</Button></section>:null;
 if(!snapshot||!projectId||!versionId||snapshot.projectId!==projectId||snapshot.versionId!==versionId)return minimal?<section className="content-controller" role="status">正在读取本版编制进展…</section>:null;
 if(snapshot.loginHref)return <section className="content-controller"><ContentProgress snapshot={snapshot}/></section>;
 const e=snapshot.view?.execution,outputRetry=truncatedTenderStep(snapshot.view),reviewRetry=failedTenderReviewStep(snapshot.view),planRetry=cappedTenderPlanStep(snapshot.view),writingRecovery=missingWritingGenerations(snapshot.view);
 const hasBusinessInput=!!e?.requests.length&&!!snapshot.view?.evidenceRequests.length;
 const restoreAuthorization=canWrite&&executionAuthorizationRequired(snapshot.view);
 const canContinue=canWrite&&e&&!restoreAuthorization&&!outputRetry&&!reviewRetry&&!tenderChildInProgress(snapshot.view)&&
  (e.state==='paused'||e.state==='authorization_required'||e.requests.length>0);
 return <section className="content-controller"><ContentProgress snapshot={snapshot}/>{snapshot.view?.inputRefresh&&<p className="content-note" role="status">{snapshot.view.inputRefresh.reason}</p>}<div className="content-target-actions">{!e?<Button disabled={!canWrite||busy||!snapshot.view} onClick={()=>void action('start')}><Icon name="list"/>交给小瑜 · 完成内容稿</Button>:<>{canWrite&&snapshot.view?.inputRefresh?.allowed&&<Button disabled={busy||snapshot.stale} onClick={()=>void action('refresh')}>按当前依据继续</Button>}{canWrite&&e.stateActions.includes('pause')&&<Button variant="outline" disabled={busy} onClick={()=>void action('pause')}>暂停整版任务</Button>}{canWrite&&e.stateActions.includes('retrySelected')&&<Button disabled={busy} onClick={()=>void action('retrySelected')}>重试失败步骤</Button>}{canWrite&&((outputRetry&&snapshot.view?.tenderOutputCanRetry)||reviewRetry||planRetry)&&<Button disabled={busy||snapshot.stale} onClick={()=>void action('retryTender')}>{planRetry?'根据需求生成目录':reviewRetry?'重试需求核验':'重试招标解读'}</Button>}{canWrite&&writingRecovery.length>0&&<Button disabled={busy||snapshot.stale} onClick={()=>{if(window.confirm('重新生成 '+writingRecovery.length+' 个中断的正文单元？新调用计入本任务额度。'))void action('regenerateWriting');}}>重新生成中断单元</Button>}{restoreAuthorization&&<Button disabled={busy||snapshot.stale} onClick={()=>void action('resume')}>恢复执行授权</Button>}{canContinue&&(hasBusinessInput?<Button onClick={onOpenAssistant}>处理待参与事项</Button>:!automaticContinuation(snapshot.view)&&<Button disabled={busy} onClick={()=>void action(e.requests.length?'continue':'resume')}>继续整版任务</Button>)}</>}<Button variant="ghost" onClick={onOpenAssistant}>查看详细进展{snapshot.view?.evidenceRequests.length?` · ${snapshot.view.evidenceRequests.length}项待参与`:''}</Button>{e&&<DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon-md" aria-label="整版任务更多操作"><Icon name="list"/></Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem disabled={busy} onSelect={()=>void sync()}>刷新进展</DropdownMenuItem>{canWrite&&e.stateActions.includes('cancel')&&<DropdownMenuItem disabled={busy} onSelect={()=>void action('cancel')}>取消整版任务</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu>}</div></section>;
}
