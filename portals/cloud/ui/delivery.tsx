'use client';
import {WorkflowLoading} from './workflow-nav';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Button,Card} from '@vxture/design-system';
import {writingApi} from './writing';
import type {Execution} from './tender';
type Entry={id:string;format:string;file_version_id:string;display_name:string;byte_size:number;sha256:string;delivery_manifest_id:string};
type Delivery={id:string;rev:string;delivery_no:string;status:string;manifest_hash:string;current_manifest_id:string;entries:Entry[];execution:Execution;audit:{audit?:{diagnostics?:{code:string;message:string;blocking:boolean}[];pages?:number;physicalVerified?:boolean;format?:string;contentVerified?:boolean}}|null};
export type DeliveryView={deliveries:Delivery[];markdownOnly?:boolean};
type Preview={fingerprint:string;canAssemble:boolean;formalReady:boolean;snapshot:{projectName:string;documentName:string;templateFileId:string|null;chapters:{title:string}[];diagnostics:{code:string;message:string;blocking:boolean}[]}};
const labels:Record<string,string>={preparing:'正在准备',draft:'草稿',ready:'待正式确认',approved:'已正式确认',stale:'依据已变化',failed:'生成失败'};
function deliveryStatusLabel(delivery:Delivery){
 const reviewedMarkdown=delivery.audit?.audit?.contentVerified===true&&
  delivery.entries.some(entry=>entry.delivery_manifest_id===delivery.current_manifest_id&&entry.format==='md');
 return delivery.status==='draft'&&reviewedMarkdown?'内容校核稿':labels[delivery.status];
}
export function deliveryFileNote(delivery:Pick<Delivery,'entries'|'current_manifest_id'|'execution'|'audit'>){
 const files=delivery.entries.filter(entry=>entry.delivery_manifest_id===delivery.current_manifest_id);
 if(files.some(entry=>entry.format==='md')){
  const contentNote=delivery.audit?.audit?.contentVerified?'正文已采用，并完成当前依据下的全稿核验。':'内容稿尚有核对事项，请查看稿内说明。';
  return contentNote+' Markdown 不包含正式分页或签章核验。';
 }
 if(delivery.execution?.steps.some(step=>step.key==='convert')&&files.some(entry=>entry.format==='docx')&&!files.some(entry=>entry.format==='pdf')){
  return 'PDF 尚未生成，不影响下载已核验的 DOCX 草稿。';
 }
 return null;
}
export function DeliveryProgress({view,detailed=false}:{view:DeliveryView|null;detailed?:boolean}){
 const d=view?.deliveries[0],run=d?.execution;
 return <div className="delivery-progress" role="status"><div><span className="cloud-ai-dot"/><strong>{run?.label??'尚未开始生成成果'}</strong><small>{run?run.completed+' / '+run.total+' 步':''}</small></div>{run&&<progress max={run.total||1} value={run.completed}/>}<p>{run?.state==='waiting_capability'?'DOCX已保留，PDF等待配置可核验的ONLYOFFICE转换能力。':d?deliveryStatusLabel(d):'从已采用正文生成 Markdown 内容稿，直接核对与下载。'}</p>{d?.audit?.audit?.pages&&<p>实际分页：{d.audit.audit.pages} 页</p>}{detailed&&run?.steps.map(s=><div key={s.stepId} className="delivery-step"><span>{({delivery_assemble:run.steps.some(step=>step.key==='markdown')?'组装 Markdown':'组装成果',delivery_register:'核验并登记成果',delivery_convert:'ONLYOFFICE分页与转换'} as Record<string,string>)[s.key==='assemble'?'delivery_assemble':s.key==='convert'?'delivery_convert':'delivery_register']??'成果处理'}</span><small>{({pending:'待处理',running:'处理中',succeeded:'已完成',verifying:'核验中',waiting_capability:'等待能力',reconciling:'核对执行结果',cancelled:'已停止',failed:'未完成',unknown_outcome:'结果待核对',blocked:'等待前序',ready:'可执行'} as Record<string,string>)[s.state]??'等待处理'}</small></div>)}</div>;
}
export function DeliveryAssistant({view}:{view:DeliveryView|null}){return <div className="tender-assistant"><DeliveryProgress view={view} detailed/><p>小瑜使用已采用正文生成内容稿，保留每次修订与依据。Markdown 可先核对内容；正式版式和签章另行验收。</p></div>;}
export function DeliveryWorkspace({minimal=false,managed=false,coordinated=false,projectId,versionId,stage,canWrite,canApprove,onSnapshot,onOpenAssistant,onNavigate}: {minimal?:boolean;managed?:boolean;coordinated?:boolean;projectId:string;versionId:string;stage:string;canWrite:boolean;canApprove:boolean;onSnapshot:(v:DeliveryView|null)=>void;onOpenAssistant:()=>void;onNavigate:(p:string)=>void}){
 const base='projects/'+projectId+'/versions/'+versionId+'/delivery',versionBase='/projects/'+projectId+'/versions/'+versionId;
 const [view,setView]=useState<DeliveryView|null>(null),[preview,setPreview]=useState<Preview|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[format,setFormat]=useState<'md'|'docx'|'pdf'>('md');const generation=useRef(0);
 const read=useCallback(async()=>{const n=generation.current;try{const v=await writingApi<DeliveryView>(base);if(n!==generation.current)return;if(v.markdownOnly)setFormat('md');setView(old=>{if(old&&old.deliveries[0]?.execution?.runId===v.deliveries[0]?.execution?.runId&&BigInt(old.deliveries[0]?.execution.sourceSequence??0)>BigInt(v.deliveries[0]?.execution.sourceSequence??0))return old;onSnapshot(v);return v;});}catch(e){if(n===generation.current)setError(e instanceof Error?e.message:'暂时无法同步成果');}},[base,onSnapshot]);
 useEffect(()=>{generation.current++;setView(null);setPreview(null);setBusy(false);setError('');void read();const timer=setInterval(()=>void read(),2000);return()=>{generation.current++;clearInterval(timer);};},[read]);
 async function action(fn:()=>Promise<unknown>){if(busy)return;setBusy(true);setError('');const n=generation.current;try{await fn();if(n===generation.current)await read();}catch(e){if(n===generation.current)setError(e instanceof Error?e.message:'操作未完成');}finally{if(n===generation.current)setBusy(false);}}
 const current=view?.deliveries[0],run=current?.execution;
 async function preflight(mode:'draft'|'candidate'='candidate',selected=format){
  const n=generation.current,p=await writingApi<Preview>(base+'/preview?mode='+mode+'&format='+(selected==='md'?'md':'docx'));
  if(n!==generation.current)throw Error('页面已切换，请在当前版本重新操作');setPreview(p);return p;
 }
 async function start(mode:'draft'|'candidate'='candidate'){
  const selected=mode==='draft'?'md':format,n=generation.current;
  const submit=async()=>{
   const p=await preflight(mode,selected);
   if(!p.canAssemble)return false;
   await writingApi(base+'/start',{schemaVersion:1,requestId:crypto.randomUUID(),idempotencyKey:crypto.randomUUID(),expectedRevision:'0',payload:{fingerprint:p.fingerprint,mode,formats:selected==='md'?['md']:selected==='pdf'?['docx','pdf']:['docx']}});
   return true;
  };
  const submitted=await submit().catch((error:unknown)=>{
   // Draft assembly can use the latest snapshot of this version after a confirmed rejection.
   if(mode==='draft'&&generation.current===n&&error instanceof Error&&'code' in error&&error.code==='INPUT_STALE')return submit();
   throw error;
  });
  if(submitted&&generation.current===n&&(!coordinated||minimal))onOpenAssistant();
 }
 async function control(operation:string){if(!run)return;await writingApi(base+'/control',{schemaVersion:2,requestId:crypto.randomUUID(),idempotencyKey:crypto.randomUUID(),expectedRevision:run.revision,operation,payload:{runId:run.runId}});}
 if(!view)return <WorkflowLoading title={stage==='layout'?'成果排版':'成果导出'} error={error} className="delivery-stage" onReload={()=>void read()}/>;
 return <section className="tender-workspace delivery-stage" aria-busy="false"><header className="tender-context"><div><strong>{stage==='layout'?'成果排版':'成果导出'}</strong><span className="cloud-tag">{current?deliveryStatusLabel(current):'尚未生成'}</span></div><Button variant="ghost" onClick={()=>onNavigate('/projects/'+projectId)}>项目概览</Button></header><div className="tender-scroll delivery-content">
 {error&&<p className="document-feedback" role="alert">{error}</p>}{(!managed||coordinated&&!!run)&&<DeliveryProgress view={view}/>}
 <div className="delivery-columns"><article><div className="delivery-section-title"><h2>{stage==='layout'?'正文与格式快照':'成果修订'}</h2><div className="flex flex-wrap gap-sm"><Button variant="outline" disabled={busy} onClick={()=>void action(preflight)}>核对生成条件</Button>{stage==='export'&&coordinated&&format==='md'&&canWrite&&<Button disabled={busy||!!run&&['running','queued','verifying','waiting_retry','reconciling'].includes(run.state)} onClick={()=>void action(()=>start(minimal?'candidate':'draft'))}>{minimal?'更新 Markdown 内容稿':'生成 Markdown 草稿'}</Button>}</div></div>{preview&&<Card className="delivery-summary"><strong>{preview.snapshot.projectName} · {preview.snapshot.documentName}</strong><p>{preview.snapshot.chapters.length} 个已有正文章节 · {format==='md'?'Markdown 不依赖模板或排版服务':preview.snapshot.templateFileId?'已固定本版DOCX模板':'使用本版格式'}</p><div className="delivery-chapter-tags">{preview.snapshot.chapters.map(c=><span className="cloud-tag" key={c.title}>{c.title}</span>)}</div>{preview.snapshot.diagnostics.map((d,i)=><p key={i}>{d.blocking?'待处理：':'提示：'}{d.message}</p>)}</Card>}
 {!managed&&!view?.deliveries.length&&<Card className="delivery-empty"><span className="cloud-assistant-symbol">✦</span><h2>让小瑜组装你的成果</h2><p>先生成轻量 Markdown，直接浏览和下载已采用正文、表格与引用依据。{!view.markdownOnly&&'需要 DOCX 或 PDF 时可另选成果格式。'}</p></Card>}
 {view?.deliveries.map(d=>{const note=deliveryFileNote(d);return <Card key={d.id} className="delivery-output" data-state={d.status}><div className="delivery-section-title"><strong>成果 {String(d.delivery_no).padStart(2,'0')}</strong><span className="cloud-tag">{deliveryStatusLabel(d)}</span></div>{d.status==='stale'&&<p className="delivery-result-note">这份成果对应较早的依据或正文，保留作历史核对。请按当前内容生成新稿后使用。</p>}{d.entries.filter(e=>e.delivery_manifest_id===d.current_manifest_id).map(e=><div className="delivery-file" key={e.id}><span className="delivery-format">{e.format.toUpperCase()}</span><div className="delivery-file-info"><strong>{e.display_name}</strong><small>{(Number(e.byte_size)/1024).toFixed(1)} KB · 字节已核验</small></div><div className="delivery-file-actions"><a className="delivery-download" href={'/projects/'+projectId+'/files/'+e.file_version_id+'?versionId='+versionId+'&from='+stage}>浏览{e.format.toUpperCase()}</a><a className="delivery-download" href={'/api/jadera/'+base+'/'+d.id+'/downloads/'+e.format}>下载{e.format.toUpperCase()}</a>{e.format==='docx'&&canWrite&&d.status!=='approved'&&<Button variant="ghost" disabled={busy} onClick={()=>void action(async()=>{const copy=await writingApi<{fileVersionId:string}>('files/'+e.file_version_id+'/delivery-copy?projectId='+projectId+'&versionId='+versionId,{idempotencyKey:'delivery-copy-'+e.id});onNavigate('/projects/'+projectId+'/files/'+copy.fileVersionId+'?versionId='+versionId+'&from='+stage);})}>创建编辑副本</Button>}</div></div>)}{note&&<p>{note}</p>}{d.audit?.audit?.diagnostics?.map((x,i)=><p key={i}>{x.message}</p>)}{!minimal&&d.status==='ready'&&<Button disabled={busy||!canApprove} onClick={()=>void action(async()=>{if(window.confirm('确认本成果并冻结整版？确认后，后续内容修改需要新建版本。'))await writingApi(base+'/'+d.id+'/approve',{schemaVersion:1,requestId:crypto.randomUUID(),idempotencyKey:crypto.randomUUID(),expectedRevision:d.rev,payload:{manifestHash:d.manifest_hash}});})}>正式确认并冻结版本</Button>}<details><summary>修订依据</summary><code>{d.manifest_hash??'清单待登记'}</code><p>正式确认仅在正文、权限、真实分页和交付核验全部满足后开放。</p></details></Card>;})}
 </article><aside className="delivery-context"><Card><h3>成果设置</h3><p>{format==='md'?'直接交付内容，不依赖 Office、模板和分页。':'模板、页眉页脚和文件名称沿用本版配置。'}</p>{!minimal&&<Button variant="outline" onClick={()=>onNavigate(versionBase+'/edit')}>查看版本配置</Button>}<label className="delivery-option">成果格式<select aria-label="成果格式" value={format} disabled={busy} onChange={e=>{setFormat(e.target.value as typeof format);setPreview(null);}}><option value="md">Markdown · 轻量内容稿</option>{!view.markdownOnly&&<><option value="docx">DOCX</option><option value="pdf">DOCX 和 PDF</option></>}</select></label><p>生成条件未齐时保留草稿，正式交付需独立核验与用户确认。修改正文会使旧成果保留为历史。</p></Card><Card><h3>内容与原件</h3><p>需要调整内容请回到正文；招标文件和模板原件不会被排版操作修改。</p><Button variant="ghost" onClick={()=>onNavigate(versionBase+'/writing')}>返回正文编写</Button></Card></aside></div>
 </div>{!coordinated&&<details className="workflow-stage-tools" open={!managed}><summary>本环节操作</summary><footer className="tender-actions"><Button variant="outline" disabled={busy} onClick={()=>void read()}>刷新进展</Button>{run?.stateActions.includes('pause')&&<Button variant="outline" disabled={busy||!canWrite} onClick={()=>void action(()=>control('pause'))}>暂停</Button>}{run?.stateActions.includes('cancel')&&<Button variant="outline" disabled={busy||!canWrite} onClick={()=>void action(()=>control('cancel'))}>停止</Button>}{run?.stateActions.includes('resume')&&<Button disabled={busy||!canWrite} onClick={()=>void action(()=>control('resume'))}>{run.state==='waiting_capability'?'重新检查转换能力':'继续执行'}</Button>}<Button disabled={busy||!canWrite||!!run&&['running','queued','verifying','waiting_capability','unknown_outcome','authorization_required','paused'].includes(run.state)} onClick={()=>void action(start)}>交给小瑜生成成果</Button></footer></details>}</section>;
}
