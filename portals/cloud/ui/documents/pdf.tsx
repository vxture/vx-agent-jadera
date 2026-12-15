'use client';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@vxture/design-system';
import type {PDFDocumentProxy} from 'pdfjs-dist';
const assets='/pdfjs/6.5.438/';
function readError(error: unknown, passwordRequired: boolean) {
 if (passwordRequired || error instanceof Error && error.name === 'PasswordException') return '此PDF需要密码，请下载原件打开。';
 if (error instanceof Error && error.name === 'InvalidPDFException') return 'PDF无法读取，文件可能损坏，请下载原件核对。';
 if (error instanceof Error && error.name === 'ResponseException' && 'status' in error) {
  if ([401, 403].includes(Number(error.status))) return '当前会话无法读取PDF，请重新核验访问权限。';
  if (error.status === 404) return 'PDF原件暂无法访问，请返回项目核对文件。';
  if (error.status === 422) return 'PDF无法读取，文件可能损坏，请下载原件核对。';
 }
 return '暂时无法读取PDF，请重新打开原件后重试。';
}
function PdfPage({doc,page,scale,thumbnail=false}:{doc:PDFDocumentProxy;page:number;scale:number;thumbnail?:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null),text=useRef<HTMLDivElement>(null),[error,setError]=useState('');
 useEffect(()=>{let stopped=false;let render:{cancel():void}|undefined,layer:{cancel():void}|undefined;
  void (async()=>{try{const p=await doc.getPage(page);if(stopped||!canvas.current)return;const viewport=p.getViewport({scale}),c=canvas.current;
   // Bound one rendered surface. Search never creates canvases for every page.
   if(viewport.width*viewport.height>16000000)throw Error('缩放超过当前画布范围，请缩小后查看。');
   c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);c.style.width=viewport.width+'px';c.style.height=viewport.height+'px';
   const task=p.render({canvas:c,viewport});render=task;await task.promise;
   if(!thumbnail&&text.current&&!stopped){const api=await import('pdfjs-dist');text.current.replaceChildren();const l=new api.TextLayer({textContentSource:await p.getTextContent(),container:text.current,viewport});layer=l;await l.render();}
  }catch(e){if(!stopped)setError(e instanceof Error?e.message:'PDF页面无法读取。');}})();
  return()=>{stopped=true;render?.cancel();layer?.cancel();};
 },[doc,page,scale,thumbnail]);
 return error?<p role="alert">{error}</p>:<div className="document-pdf-page" style={{'--scale-factor':scale} as React.CSSProperties}><canvas ref={canvas} aria-label={'PDF第'+page+'页'}/>{!thumbnail&&<div ref={text} className="textLayer"/>}</div>;
}
export function PdfReader({url,sha256}:{url:string;sha256:string}){
 const [doc,setDoc]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(1),[scale,setScale]=useState(1),[error,setError]=useState(''),[search,setSearch]=useState(''),[matches,setMatches]=useState<number[]>([]),[searching,setSearching]=useState(false),[searchStatus,setSearchStatus]=useState('');
 const generation=useRef(0),searchRun=useRef(0),viewport=useRef<HTMLDivElement>(null);
 useEffect(()=>{const n=++generation.current;let task:{destroy():Promise<void>}|undefined,passwordRequired=false;setError('');setDoc(null);
  void(async()=>{try{const api=await import('pdfjs-dist');if(n!==generation.current)return;api.GlobalWorkerOptions.workerSrc=assets+'pdf.worker.min.mjs';const t=api.getDocument({url,cMapUrl:assets+'cmaps/',cMapPacked:true,standardFontDataUrl:assets+'standard_fonts/',wasmUrl:assets+'wasm/',useSystemFonts:true});task=t;t.onPassword=()=>{passwordRequired=true;setError('此PDF已加密，请下载原件并使用密码打开。');void t.destroy();};const d=await t.promise;if(n!==generation.current){await t.destroy();return;}setDoc(d);const p=Number(new URLSearchParams(location.hash.slice(1)).get('page')??1);setPage(Math.max(1,Math.min(d.numPages,Number.isFinite(p)?p:1)));}catch(e){if(n===generation.current)setError(readError(e,passwordRequired));}})();
  return()=>{generation.current++;searchRun.current++;void task?.destroy();};
 },[url,sha256]);
 const jump=(n:number)=>{if(!doc)return;const p=Math.max(1,Math.min(doc.numPages,n));setPage(p);history.replaceState(null,'','#page='+p);viewport.current?.scrollTo(0,0);};
 const fit=async()=>{if(!doc||!viewport.current)return;const p=await doc.getPage(page),v=p.getViewport({scale:1});setScale(Math.max(.25,Math.min(3,(viewport.current.clientWidth-48)/v.width)));};
 const find=async()=>{if(!doc||!search.trim())return;const n=++searchRun.current,found:number[]=[];setSearching(true);setMatches([]);try{for(let p=1;p<=doc.numPages;p++){if(n!==searchRun.current)return;const item=await doc.getPage(p),text=await item.getTextContent();if(text.items.map(i=>'str'in i?i.str:'').join('').toLocaleLowerCase().includes(search.toLocaleLowerCase()))found.push(p);setSearchStatus(`已搜索 ${p}/${doc.numPages} 页`);}if(n===searchRun.current){setMatches(found);setSearchStatus(found.length?`在 ${found.length} 页找到内容`:'未找到匹配内容');if(found[0])jump(found[0]);}}catch{if(n===searchRun.current)setSearchStatus('搜索未完成，请重试。');}finally{if(n===searchRun.current)setSearching(false);}};
 if(error)return <p role="alert" className="document-feedback error">{error}</p>;
 if(!doc)return <p role="status" className="document-feedback">正在读取PDF页结构…</p>;
 return <><div className="document-toolbar"><Button variant="ghost" disabled={page===1} onClick={()=>jump(page-1)}>上一页</Button><label>页 <input aria-label="PDF页码" type="number" min="1" max={doc.numPages} value={page} onChange={e=>jump(Number(e.target.value)||1)}/></label><span>/ {doc.numPages}</span><Button variant="ghost" disabled={page===doc.numPages} onClick={()=>jump(page+1)}>下一页</Button><Button variant="ghost" onClick={()=>void fit()}>适宽</Button><Button variant="ghost" onClick={()=>setScale(Math.min(3,scale+.25))}>放大</Button><Button variant="ghost" onClick={()=>setScale(Math.max(.25,scale-.25))}>缩小</Button><form onSubmit={e=>{e.preventDefault();void find();}}><input aria-label="搜索PDF" value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索原文"/><Button variant="ghost" disabled={searching} type="submit">搜索</Button>{searching&&<Button variant="ghost" onClick={()=>{searchRun.current++;setSearching(false);setSearchStatus('搜索已取消');}}>取消</Button>}</form></div><div className="document-search-results" role="status">{searchStatus}{matches.map(p=><button key={p} onClick={()=>jump(p)}>第 {p} 页</button>)}</div><div className="document-pdf"><nav aria-label="PDF缩略图">{Array.from({length:Math.min(5,doc.numPages)},(_,i)=>Math.max(1,Math.min(doc.numPages-4,page-2))+i).map(p=><button className={p===page?'active':''} key={p} onClick={()=>jump(p)}><PdfPage doc={doc} page={p} scale={.16} thumbnail/><span>第 {p} 页</span></button>)}</nav><div ref={viewport} className="document-pdf-viewport"><PdfPage doc={doc} page={page} scale={scale}/></div></div></>;
}
