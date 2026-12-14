'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button,Icon,NativeSelect} from '@vxture/design-system';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {PdfReader} from './pdf';
import {OfficeReader} from './office';
import {ImageReader} from './image';
type Meta={fileVersionId:string;name:string;format:string;size:number;sha256:string;readable:boolean;readReason:string;editable:boolean;reason:string;assetId:string|null;assetRevision:string|null;versions:{file_version_id:string;display_name:string}[]};
export async function documentRequest<T>(url:string,body?:unknown):Promise<T>{const r=await fetch(url,{method:body===undefined?'GET':'POST',cache:'no-store',headers:body===undefined?{}:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const v=await r.json();if(!r.ok)throw Error(v.error?.message??'文件服务暂不可用，请重试。');return v;}
export function DocumentWorkspace({fileId,projectId,draftKey,versionId,returnStage,historyItemId,historyContainer,onDirty}:{fileId:string;projectId?:string;draftKey?:string;versionId?:string;returnStage?:string;historyItemId?:string;historyContainer?:string;onDirty:(dirty:boolean)=>void}){
 const router=useRouter(),[meta,setMeta]=useState<Meta|null>(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[text,setText]=useState(''),[baseline,setBaseline]=useState(''),[officeDirty,setOfficeDirty]=useState(false),[mode,setMode]=useState('read'),[focus,setFocus]=useState(false),[reload,setReload]=useState(0),[saving,setSaving]=useState(false),[conflict,setConflict]=useState('');
 const generation=useRef(0),saveKey=useRef<string|null>(null),source=useRef<HTMLTextAreaElement>(null);
 const query=new URLSearchParams(historyItemId?{historyItemId}:projectId?{projectId,...(versionId?{versionId}:{})}:{draftKey:draftKey??'creation'}).toString(),api='/api/jadera/files/'+fileId,content=api+'/content?'+query;
 const back=historyItemId?'/projects/history?'+new URLSearchParams({container:historyContainer??'',item:historyItemId}):projectId&&versionId&&['analysis','requirements','planning','writing','review','layout','export'].includes(returnStage??'')?'/projects/'+projectId+'/versions/'+versionId+'/'+returnStage:projectId?'/projects/'+projectId:'/projects/new/project?draft='+draftKey;
 const dirty=text!==baseline||officeDirty;
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
 useEffect(()=>{const n=++generation.current,abort=new AbortController();setMeta(null);setError('');setStatus('正在读取文件信息…');setMode('read');setConflict('');setSaving(false);
  void (async()=>{try{const m=await documentRequest<Meta>(api+'/meta?'+query);if(n!==generation.current)return;setMeta(m);if(!m.readable){setStatus('');return;}if(['markdown','text'].includes(m.format)){if(m.size>8*1024*1024)throw Error('文件超过在线文本浏览范围，请下载原件。');const response=await fetch(content,{signal:abort.signal,cache:'no-store'});if(!response.ok)throw Error('读取文件内容失败，请重试。');const value=new TextDecoder('utf-8',{fatal:true}).decode(await response.arrayBuffer());if(n!==generation.current)return;setText(value);setBaseline(value);saveKey.current=null;}setStatus('');}catch(e){if(n===generation.current&&!abort.signal.aborted){setError(e instanceof Error?e.message:'文件无法读取');setStatus('');}}})();
  return()=>{generation.current++;abort.abort();};
 },[api,query,content,reload]);
 const save=async()=>{if(!meta||saving)return;const n=generation.current,submittedText=text;setSaving(true);setError('');setStatus('正在校验并保存新修订…');try{
  let assetId=meta.assetId,rev=meta.assetRevision;
  if(!assetId){const b=await documentRequest<{asset_id:string;asset_revision:string}>(api+'/register?'+query,{});if(n!==generation.current)return;assetId=b.asset_id;rev=b.asset_revision;setMeta({...meta,assetId,assetRevision:rev});}
  saveKey.current??=crypto.randomUUID();
  const result=await documentRequest<{status:string;fileVersionId:string}>('/api/jadera/assets/'+assetId+'/revisions?'+query,{baseFileVersionId:fileId,expectedRevision:rev,idempotencyKey:saveKey.current,text:submittedText});
  if(n!==generation.current)return;
  if(result.status==='succeeded'){setBaseline(submittedText);onDirty(false);setStatus('已保存新修订。本版采用的文件保持原记录。');router.push((projectId?'/projects/'+projectId:'/projects/drafts')+'/files/'+result.fileVersionId+'?'+new URLSearchParams({...(!projectId?{draftKey:draftKey??'creation'}:{}),...(versionId?{versionId}:{})}));}
  else{setConflict(result.fileVersionId);setStatus('文件已有其他修订。你的内容已保留为冲突副本，可下载核对。');}
 }catch(e){if(n===generation.current){setError(e instanceof Error?e.message:'保存未完成，内容仍保留。');setStatus('');}}finally{if(n===generation.current)setSaving(false);}};
 const goLine=(line:number)=>{const a=source.current;if(a){const start=text.split('\n').slice(0,Math.max(0,line-1)).join('\n').length+(line>1?1:0);a.focus();a.setSelectionRange(start,start);a.scrollTop=Math.max(0,(line-4)*22);}document.getElementById('document-L'+line)?.scrollIntoView({block:'center'});};
 return <section className={'document-workspace'+(focus?' document-focus':'')} aria-label="文件工作台">
  <header className="document-header"><a className="document-back" href={back} onClick={e=>{if(dirty&&!window.confirm('还有未保存的内容，确定返回吗？'))e.preventDefault();}} aria-label={returnStage?'返回编制环节':'返回项目'}><Icon name="arrow-left"/></a><Icon name="file-text"/><strong title={meta?.name}>{meta?.name??'文件工作台'}</strong><span className="cloud-tag">{meta?.editable?'内部材料': '只读'}</span><div className="document-header-actions">{meta&&meta.versions.length>1&&<NativeSelect aria-label="文件修订" value={fileId} onChange={e=>{if(!dirty||window.confirm('还有未保存内容，确定切换修订吗？'))router.push((projectId?'/projects/'+projectId:'/projects/drafts')+'/files/'+e.target.value+'?'+query+(returnStage?'&from='+encodeURIComponent(returnStage):''));}}>{meta.versions.map((v,i)=><option key={v.file_version_id} value={v.file_version_id}>修订 {meta.versions.length-i} · {v.display_name}</option>)}</NativeSelect>}<a className="document-download" href={api+'?'+query} download={meta?.name}>下载原件</a><Button variant="ghost" size="icon-md" aria-label={focus?'退出专注':'专注阅读'} onClick={()=>setFocus(!focus)}><Icon name={focus?'minimize':'maximize'}/></Button></div></header>
  {error&&<div className="document-feedback error" role="alert">{error}<Button variant="ghost" onClick={()=>{if(!dirty||window.confirm('重读会放弃未保存内容，确定吗？'))setReload(v=>v+1);}}>重新读取</Button></div>}
  {status&&<p className="document-feedback" role="status">{status}</p>}
  {conflict&&<a className="document-feedback" href={'/api/jadera/files/'+conflict+'/content?'+query} download>下载我的冲突副本</a>}
  {meta&&!meta.readable&&<div className="document-empty"><Icon name="file-text"/><h2>文件原件已保留</h2><p>{meta.readReason}</p></div>}
  {meta?.readable&&<>
   {['markdown','text'].includes(meta.format)&&<><div className="document-toolbar"><div role="group" aria-label="文本显示方式">{[['read','阅读'],['source','源码'],['split','对照']].map(([key,label])=><Button key={key} variant={mode===key?'secondary':'ghost'} onClick={()=>setMode(key)}>{label}</Button>)}</div><label>行 <input aria-label="定位行号" type="number" min="1" max={text.split('\n').length} defaultValue="1" onChange={e=>goLine(Number(e.target.value))}/></label><span className="document-toolbar-status">{dirty?'有未保存内容':meta.editable?'当前修订可编辑':meta.reason}</span>{meta.editable&&<Button disabled={!dirty||saving} onClick={()=>void save()}>{saving?'正在保存…':'保存新修订'}</Button>}</div><div className={'document-text-content mode-'+mode}>
    {mode!=='source'&&<article className="document-markdown" aria-label="阅读内容">{meta.format==='markdown'?<Markdown remarkPlugins={[remarkGfm]} skipHtml urlTransform={url=>/^(https?:|mailto:|#)/i.test(url)?url:''} components={{img:()=> <span className="cloud-muted">[外部图片未加载]</span>,a:({children,href})=><a href={href} target={href?.startsWith('#')?undefined:'_blank'} rel="noopener noreferrer">{children}</a>,h1:({children,node})=><h1 id={'document-L'+node?.position?.start.line}>{children}</h1>,h2:({children,node})=><h2 id={'document-L'+node?.position?.start.line}>{children}</h2>,h3:({children,node})=><h3 id={'document-L'+node?.position?.start.line}>{children}</h3>}}>{text}</Markdown>:<pre>{text.split('\n').map((line,i)=><span className="document-text-line" id={'document-L'+(i+1)} key={i}>{line||' '}<br/></span>)}</pre>}</article>}
    {mode!=='read'&&<textarea ref={source} className="document-source" aria-label={meta.editable?'编辑文本':'文件源码'} spellCheck={false} readOnly={!meta.editable||saving} value={text} onChange={e=>{setText(e.target.value);saveKey.current=null;}}/>}
   </div></>}
   {meta.format==='pdf'&&<PdfReader url={content} sha256={meta.sha256}/>}
   {meta.format==='image'&&<ImageReader url={content} name={meta.name}/>}
   {meta.format==='office'&&<OfficeReader api={api} query={query} editable={meta.editable} onDirty={setOfficeDirty}/>}
   {meta.format==='unsupported'&&<div className="document-empty"><Icon name="file-text"/><h2>此格式暂不支持在线浏览</h2><p>请下载原件，文件内容保持不变。</p></div>}
  </>}
 </section>;
}
