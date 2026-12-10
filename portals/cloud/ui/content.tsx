'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Button,Icon} from '@vxture/design-system';
import {writingApi} from './writing';
import type {Execution} from './tender';
import {mergeContentView} from './content-state';
import {ERROR_DEFINITIONS} from '../../../agent-server/dist/errors.js';

export type ContentView={available?:boolean;budget:{calls:number};fingerprint:string;execution:Execution|null;childExecution:Execution|null;stage:string;evidenceRequests:{key:string;title:string;reason:string;requirements:string[];units:string[]}[];waiting:{key:string;reasons:string[]}[];progress:{completed:number;total:number};deliveries:{id:string;status:string;entries:{name:string;bytes:string;hash:string}[]}[];observedAt:string};
export type ContentSnapshot={projectId:string;versionId:string;view:ContentView|null;stale:boolean;error:string};
const labels:Record<string,string>={'tender-planning':'解读与规划','writing-review':'正文编写与复核',complete:'内容稿已完成',idle:'准备编制',needs_input:'等待补充',waiting_retry:'正在承接下一阶段',queued:'准备开始',succeeded:'内容稿已完成'};
export function ContentProgress({snapshot,detailed=false}:{snapshot:ContentSnapshot;detailed?:boolean}){
 const v=snapshot.view,e=v?.execution,c=v?.childExecution,active=c?.steps.filter(s=>s.leaseLive).at(-1)??c?.steps.find(s=>s.state==='running'||s.state==='verifying')??c?.steps.find(s=>s.attempt?.errorCode),attempt=active?.attempt;
 return <div className={'content-progress'+(detailed?' detailed':'')} aria-label="整版编制进展" aria-live="polite">
  <div className="content-progress-title"><span className="cloud-ai-dot"/><strong>{e&&['paused','cancelled','failed','authorization_required','unknown_outcome','needs_input'].includes(e.state)?e.label:labels[v?.stage??'idle']??c?.label??e?.label??'交给小瑜，完成内容稿'}</strong>{snapshot.stale&&<span className="cloud-tag">连接待恢复 · 保留上次进展</span>}</div>
  <p>{e?`${v?.progress.completed??0} / ${v?.progress.total??3} 个阶段已完成`:'从招标解读到正文复核与 Markdown，按同一版本持续推进。'}</p>
  {e&&<progress aria-label="整版阶段进度" max={v?.progress.total??3} value={v?.progress.completed??0}/>}
  {attempt&&<div className="content-live-counts"><span>正文 <b>{Number(attempt.textChars).toLocaleString()}</b> 字</span><span>思考 <b>{Number(attempt.reasoningChars).toLocaleString()}</b> 字</span><small>{attempt.lastDataAt?'最近收到：'+new Date(attempt.lastDataAt).toLocaleTimeString():'等待当前调用返回数据'}</small></div>}
  {detailed&&v?.budget&&<p className="content-note">本目标调用上限 {v.budget.calls} 次，已有有效结果优先复用。</p>}
  {snapshot.error&&<p className="content-sync-feedback" role="status">{snapshot.error}</p>}
  {attempt?.errorCode&&Object.hasOwn(ERROR_DEFINITIONS,attempt.errorCode)&&<p>{ERROR_DEFINITIONS[attempt.errorCode as keyof typeof ERROR_DEFINITIONS].message}</p>}
  {detailed&&<><div className="content-request-list">{v?.evidenceRequests.map(r=><article key={r.key}><strong>{r.title}</strong><p>{r.reason}</p><small>关联 {r.requirements.length} 项要求 · {r.units.length} 个单元</small><a href={`/projects/${snapshot.projectId}/versions/${snapshot.versionId}/writing`}>补充依据并继续</a></article>)}</div>{!!v?.waiting.length&&!v.evidenceRequests.length&&<p>存在影响当前内容的资料或决定，请在对应流程核对；其他可执行单元继续推进。</p>}<p className="content-note">原始资料和人工稿保留。缺企业事实、报价或实质选择时集中提醒；Markdown 为内容稿。</p></>}
 </div>;
}
export function ContentController({projectId,versionId,profileKey,canWrite,onSnapshot,onOpenAssistant}:{projectId:string|null;versionId:string|null;profileKey:string;canWrite:boolean;onSnapshot:(s:ContentSnapshot|null)=>void;onOpenAssistant:()=>void}){
 const [location,setLocation]=useState<{projectId:string;versionId:string}|null>(null),[snapshot,setSnapshot]=useState<ContentSnapshot|null>(null),[busy,setBusy]=useState(false);const generation=useRef(0),current=useRef<ContentSnapshot|null>(null);
 const locationKey=useRef('');
 useEffect(()=>{let next:{projectId:string;versionId:string}|null=null;if(profileKey){if(projectId&&versionId){next={projectId,versionId};sessionStorage.setItem('jadera-content-location:'+profileKey,JSON.stringify(next));}else try{const v=JSON.parse(sessionStorage.getItem('jadera-content-location:'+profileKey)??'null'),uuid=/^[a-f0-9-]{36}$/i;if(v&&uuid.test(v.projectId)&&uuid.test(v.versionId))next=v;}catch{/* Saved location has no authority. */}}const key=next?profileKey+':'+next.projectId+':'+next.versionId:'';if(key===locationKey.current)return;locationKey.current=key;generation.current++;current.current=null;setSnapshot(null);onSnapshot(null);setLocation(next);},[projectId,versionId,profileKey,onSnapshot]);
 const sync=useCallback(async()=>{
  if(!location)return;const n=generation.current,base=`projects/${location.projectId}/versions/${location.versionId}/content`;
  try{const incoming=await writingApi<ContentView>(base);if(n!==generation.current)return;const view=mergeContentView(current.current?.view??null,incoming),next={...location,view,stale:false,error:''};current.current=next;setSnapshot(next);onSnapshot(next);}
  catch(e){if(n!==generation.current)return;const next={...location,view:current.current?.view??null,stale:true,error:e instanceof Error?e.message:'暂时无法同步，保留上次进展。'};current.current=next;setSnapshot(next);onSnapshot(next);}
 },[location,onSnapshot]);
 useEffect(()=>{void sync();const timer=setInterval(()=>void sync(),2000);return()=>clearInterval(timer);},[sync]);
 async function action(operation:'start'|'pause'|'resume'|'cancel'|'continue'|'retrySelected'){
  if(!location||!snapshot?.view||busy)return;setBusy(true);onOpenAssistant();const base=`projects/${location.projectId}/versions/${location.versionId}/content`;
  try{const e=snapshot.view.execution,key=crypto.randomUUID();if(operation==='start')await writingApi(base+'/start',{schemaVersion:1,requestId:key,idempotencyKey:key,expectedRevision:'0',payload:{fingerprint:snapshot.view.fingerprint}});
   else{if(!e)return;const q=e.requests[0],decide=operation==='continue'&&q;await writingApi(base+'/control',{schemaVersion:2,requestId:key,idempotencyKey:key,expectedRevision:e.revision,operation:decide?'decide':operation==='continue'?'resume':operation,payload:{runId:e.runId,...(operation==='retrySelected'?{stepIds:e.steps.filter(s=>s.state==='failed').map(s=>s.stepId)}:{}),...(decide?{requestId:q.id,fingerprint:q.fingerprint,choice:'continue'}:{})}});}await sync();
  }catch(e){const next={...snapshot,error:e instanceof Error?e.message:'操作未完成，请刷新后重试。'};setSnapshot(next);onSnapshot(next);}finally{setBusy(false);}
 }
 if(snapshot?.view?.available===false)return null;
 if(!snapshot||!projectId||!versionId||snapshot.projectId!==projectId||snapshot.versionId!==versionId)return null;
 const e=snapshot.view?.execution;
 return <section className="content-controller"><ContentProgress snapshot={snapshot}/><div className="content-target-actions">{!e?<Button disabled={!canWrite||busy||!snapshot.view} onClick={()=>void action('start')}><Icon name="list"/>交给小瑜 · 完成内容稿</Button>:<><Button variant="outline" disabled={busy} onClick={()=>void sync()}>刷新进展</Button>{canWrite&&e.stateActions.includes('pause')&&<Button variant="outline" disabled={busy} onClick={()=>void action('pause')}>暂停整版任务</Button>}{canWrite&&e.stateActions.includes('retrySelected')&&<Button disabled={busy} onClick={()=>void action('retrySelected')}>重试失败步骤</Button>}{canWrite&&(e.state==='paused'||e.state==='authorization_required'||e.requests.length>0)&&<Button disabled={busy} onClick={()=>void action(e.requests.length?'continue':'resume')}>继续整版任务</Button>}{canWrite&&e.stateActions.includes('cancel')&&<Button variant="ghost" disabled={busy} onClick={()=>void action('cancel')}>取消整版任务</Button>}</>}<Button variant="ghost" onClick={onOpenAssistant}>查看详细进展</Button></div></section>;
}
